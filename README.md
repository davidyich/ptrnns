# PTRNNS

Выберите один из 27 типов векторных узоров, настройте форму и цвета. Рисунок можно скачать в SVG, а анимацию сохранить в SVG, MP4, WebM или Lottie.

[Открыть редактор](https://davidov.zip/ptrnns)

## Локальный запуск

Нужен Node.js 24.15 или новее.

```sh
npm ci
npm run dev
```

## Сборка и тесты

Сборка сохраняется в `dist/`. Для браузерных тестов установите Chromium командой `npx playwright install chromium` или укажите путь к Chrome в `PTRNNS_CHROME`.

```sh
npm test
npm run build
npm run test:browser
npm run test:workspace
npm run test:raster
npm run test:performance
```
