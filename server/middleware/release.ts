// Which version of the site answers: commit of the build (GitHub Actions), e.g. "X-Release: 44ae503".
// Lets anyone check from outside that a deployment went through.
export default defineEventHandler((event) => {
  setResponseHeader(event, 'X-Release', String(useRuntimeConfig().release || 'local'))
})
