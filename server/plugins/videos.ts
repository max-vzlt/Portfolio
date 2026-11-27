/** At start-up: compress the videos that have not been optimised yet (needs ffmpeg). */
export default defineNitroPlugin(() => {
  setTimeout(() => {
    queuePendingVideos().catch((err) => console.warn('[video]', err))
  }, 2500)
})
