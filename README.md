# CloutScore: как выложить на cloutscore.site (Cloudflare Pages)

## 1. База для рейтинга (D1)
1. Cloudflare → Workers & Pages → D1 → Create database → имя `cloutscore`.
2. Откройте базу → Console → вставьте содержимое `schema.sql` → Execute.
3. Скопируйте Database ID и впишите его в `wrangler.toml` вместо `PUT-YOUR-D1-DATABASE-ID-HERE`.

## 2. Сайт
1. Workers & Pages → Create → Pages → загрузите эту папку целиком (или подключите GitHub-репозиторий с ней).
   Папка `functions/` обязательна: это сервер рейтинга (`/api/leaderboard`).
2. В проекте Pages → Settings → Bindings → Add → D1 database: имя переменной `DB`, база `cloutscore`.
3. Custom domains → добавьте `cloutscore.site`.

## 3. Счётчик посещений без cookies
Проект Pages → Metrics → Web Analytics → Enable. Код вставлять не нужно, Cloudflare добавит его сам.

## Что хранится
Только если человек сам нажал «Add me to the leaderboard»: ник в X, балл, уровень, число подписчиков и время.
Балл пересчитывается на сервере из цифр, поэтому прислать «100/100» просто так нельзя.
Один ник можно обновлять не чаще раза в 10 минут.
Скриншоты на сервер не отправляются никогда.

Если меняете `scoring.js`, скопируйте модель и в `functions/_scoring.js` (там в начале `const window = {};`, в конце `export const compute = window.XC_SCORE.compute;`).

## Карточка ссылки в X
Мета-теги уже в `<head>` index.html, картинка `og.png` (2400×1260) лежит рядом с сайтом.
Чтобы проверить: откройте https://cloutscore.site/og.png в браузере, картинка должна открыться без входа.
Пост: текст в одну строку, затем пробел и ссылка самой последней. X спрячет ссылку и покажет карточку.
Если X закешировал старую карточку, добавьте к ссылке `?v=2`.
