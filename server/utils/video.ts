import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import type { Media } from '#shared/types'

/*
 * Video optimisation with ffmpeg (if it is installed on the machine):
 *  - H.264 MP4, at most 1600 px wide, "fast start" (plays while downloading)
 *  - a poster image (webp), the real width / height and the duration
 * The original file is kept next to it. Runs in the background, one video at
 * a time; without ffmpeg the original is simply served as before.
 */

const MAX_WIDTH = 1600
const CRF = '28'
/** Changing the settings re-encodes every video at the next start. */
export const VIDEO_PROFILE = `h264-${MAX_WIDTH}-crf${CRF}`

let ffmpegBin: string | null | undefined

function run(cmd: string, args: string[], timeoutMs = 15 * 60 * 1000): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    let err = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.stdout.on('data', (d) => out.push(d))
    child.stderr.on('data', (d) => (err = (err + d).slice(-20000)))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr: err })
      else reject(new Error(`${cmd} exited with ${code}: ${err.slice(-600)}`))
    })
  })
}

/** Path of a working ffmpeg (NUXT_FFMPEG_PATH, or "ffmpeg" on the PATH), or null. */
export async function findFfmpeg(): Promise<string | null> {
  if (ffmpegBin !== undefined) return ffmpegBin
  if (String(useRuntimeConfig().videoOptimize) === 'false') return (ffmpegBin = null)
  const configured = String(useRuntimeConfig().ffmpegPath || '').trim()
  for (const bin of [configured, 'ffmpeg'].filter(Boolean)) {
    try {
      await run(bin, ['-hide_banner', '-version'], 10000)
      return (ffmpegBin = bin)
    } catch {}
  }
  return (ffmpegBin = null)
}

/** Width, height and duration read from ffmpeg's description of the file. */
async function probe(bin: string, file: string) {
  // "ffmpeg -i" without output exits with an error but prints the streams
  const info = await run(bin, ['-hide_banner', '-i', file]).catch((e: Error) => ({ stderr: e.message }))
  const size = /Stream #\d+:\d+[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/.exec(info.stderr)
  const dur = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(info.stderr)
  return {
    width: size ? Number(size[1]) : undefined,
    height: size ? Number(size[2]) : undefined,
    duration: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : undefined,
  }
}

export type VideoResult = Pick<Media, 'file' | 'size' | 'width' | 'height' | 'duration' | 'poster' | 'source'>

/** Transcodes uploads/<id>/<source> and extracts a poster. */
export async function optimizeVideo(dir: string, source: string): Promise<VideoResult | null> {
  const bin = await findFfmpeg()
  if (!bin) return null
  const src = join(dir, source)
  const tmp = join(dir, 'web.tmp.mp4')
  await run(bin, [
    '-y', '-hide_banner', '-loglevel', 'error', '-i', src,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', `scale='trunc(min(${MAX_WIDTH},iw)/2)*2':-2:flags=lanczos`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
    '-movflags', '+faststart',
    tmp,
  ])
  const [orig, made] = await Promise.all([fs.stat(src), fs.stat(tmp)])
  // keep the original when it is already lighter (and plays everywhere)
  const keepOriginal = made.size >= orig.size && /\.mp4$/i.test(source)
  let file = source
  let size = orig.size
  if (keepOriginal) await Promise.all([fs.rm(tmp, { force: true }), fs.rm(join(dir, 'web.mp4'), { force: true })])
  else {
    await fs.rename(tmp, join(dir, 'web.mp4'))
    file = 'web.mp4'
    size = made.size
  }
  const meta = await probe(bin, join(dir, file))

  // poster: a frame at 1 s (or a third of the video when it is shorter)
  let poster: string | undefined
  try {
    const at = Math.max(0, Math.min(1, (meta.duration || 3) / 3))
    const { stdout } = await run(bin, ['-hide_banner', '-loglevel', 'error', '-ss', at.toFixed(2), '-i', join(dir, file), '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'])
    if (stdout.length) {
      await sharp(stdout).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toFile(join(dir, 'poster.webp'))
      poster = 'poster.webp'
    }
  } catch {}

  return { file, size, width: meta.width, height: meta.height, duration: meta.duration, poster, source }
}

/* ------------------------------------------------------------- queue */
let chain: Promise<unknown> = Promise.resolve()
const queued = new Set<string>()

/** Optimises a stored video in the background and updates the database. */
export function queueVideo(id: string) {
  if (queued.has(id)) return
  queued.add(id)
  chain = chain
    .then(async () => {
      const db = await getDB()
      const m = db.media.find((x) => x.id === id)
      if (!m || m.kind !== 'video' || m.videoOpt === 'failed' || (m.videoOpt === 'done' && m.videoProfile === VIDEO_PROFILE)) return
      const dir = join(uploadsDir(), m.id)
      const source = m.source || m.file
      let res: VideoResult | null = null
      let failed = false
      try {
        res = await optimizeVideo(dir, source)
      } catch (err) {
        failed = true
        console.warn(`[video] ${m.id}: ${(err as Error).message.slice(0, 300)}`)
      }
      if (!res && !failed) return // no ffmpeg: try again on a later start
      await mutateDB((d) => {
        const x = d.media.find((y) => y.id === id)
        if (!x) return
        if (res) Object.assign(x, Object.fromEntries(Object.entries(res).filter(([, v]) => v !== undefined)))
        x.videoOpt = res ? 'done' : 'failed'
        if (res) x.videoProfile = VIDEO_PROFILE
      })
      if (res) console.info(`[video] ${m.id}: ${(m.size / 1e6).toFixed(1)} Mo → ${(res.size / 1e6).toFixed(1)} Mo`)
    })
    .catch((err) => console.warn('[video]', err))
    .finally(() => queued.delete(id))
}

/** Queues every video that has not been optimised yet (called at start-up). */
export async function queuePendingVideos() {
  if (!(await findFfmpeg())) {
    console.info('[video] ffmpeg introuvable : les vidéos sont servies telles quelles')
    return
  }
  const db = await getDB()
  for (const m of db.media) {
    if (m.kind === 'video' && m.videoOpt !== 'failed' && !(m.videoOpt === 'done' && m.videoProfile === VIDEO_PROFILE)) queueVideo(m.id)
  }
}
