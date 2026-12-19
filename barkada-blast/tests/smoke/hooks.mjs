export async function resolve(spec, ctx, next) {
  if (spec === 'three' && ctx.parentURL && ctx.parentURL.includes('/game/js/')) return next(new URL('./shim.mjs', import.meta.url).href, ctx);
  return next(spec, ctx);
}
