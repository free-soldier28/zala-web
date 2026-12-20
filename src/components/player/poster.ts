/**
 * Заглушка на время загрузки потока. Без неё Android WebView показывает
 * стандартную белую картинку с кнопкой Play вместо кадра видео; заменяем
 * её тёмным фоном в стиле плеера с едва заметным словом ZALA.
 */
export const VIDEO_POSTER =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">' +
      '<defs><radialGradient id="g" cx="50%" cy="-10%" r="130%">' +
      '<stop offset="0" stop-color="#232b35"/><stop offset="0.55" stop-color="#0c0f13"/>' +
      '</radialGradient></defs>' +
      '<rect width="1920" height="1080" fill="url(#g)"/>' +
      '<text x="960" y="565" text-anchor="middle" font-family="Inter,Segoe UI,Arial,sans-serif" ' +
      'font-size="92" font-weight="700" letter-spacing="18" fill="#eef1f5" fill-opacity="0.12">ZALA</text>' +
      '</svg>',
  )
