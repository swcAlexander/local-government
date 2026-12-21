This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Погосподарська книга

Площі земельних ділянок у формі додавання господарства вводяться в гектарах
із точністю до чотирьох знаків після коми.

Господарство може містити необов'язкову адресу: населений пункт, вулицю та
номер будинку. Натискання на номер або рядок відкриває форму редагування
господарства, включно з адресою та землею. Додавання і редагування
господарств та мешканців відбувається у вікнах поверх таблиці.
Господарство видаляється лише після підтвердження, разом із записаними в
ньому мешканцями.

Таблиця сортується за зростанням числової частини номера до дефіса; ознака
після дефіса на порядок не впливає. Записи без числового номера показуються
після пронумерованих.

Розділ «Статистика» підраховує господарства, площі землі та зареєстрованих
людей за даними поточного облікового запису; доступні фільтри за населеним
пунктом і вулицею. Діти до 18 років та люди 80+ враховуються, якщо їхня
реєстрація діє на дату запиту за київським часом. Дата зняття означає, що
людина вже не зареєстрована з цього дня. Список 80+ містить ПІБ, дату
народження, номер і адресу господарства. Кожен запис мешканця рахується окремо;
автоматичне виявлення дублікатів не реалізовано.

Земля підсумовується з точністю до 0,0001 га. Загальний показник включає
ОЖБ, ОСГ, обидва види паю та користування, але не оренду; це сума категорій,
а не гарантія кількості унікальних ділянок. Різниця регістру та зайві пробіли
в назвах адрес ігноруються, але різні написання автоматично не об'єднуються.
Незаповнені адреси й відсутні значення землі показуються як попередження;
наявні нулі неможливо відрізнити від порожніх полів, раніше збережених як 0.
Некоректні записи людей не включаються в показники. Дані є поточним станом,
а не історичним зрізом; родинні зв'язки та багатодітність ще не реалізовано.

Авторизований користувач може переглядати власні господарства та додавати,
редагувати й видаляти записи про їхніх мешканців. У записі зазначаються ПІБ,
дати народження та реєстрації, необов'язкова дата зняття з реєстрації і
позначка власника. При призначенні нового власника попередня позначка
знімається. Дата зняття, яка вже настала, позначається в списку; майбутня
дата відображається як заплановане зняття.

Маршрути `GET` і `PUT /api/objects/[id]` та
`POST /api/objects/[id]/members`, `PUT` і
`DELETE /api/objects/[id]/members/[memberId]` потребують авторизації та
працюють лише з господарством поточного користувача. `PUT /api/objects/[id]`
не дозволяє змінювати власника облікового запису господарства.
`POST /api/objects` і `PUT /api/objects/[id]` повертають збережене
господарство в полі `data`.
`DELETE /api/objects?id=...` видаляє лише господарство поточного користувача
і повертає 404, якщо воно не знайдене.
`GET /api/objects/statistics` повертає статистику лише авторизованого
користувача; параметри `settlement` і `street` необов'язкові. Відповідь не
кешується; некоректні значення землі повертають помилку 422.

Ізольовані перевірки цих маршрутів без підключення до БД:
`node --test tests/household-routes.test.cjs`.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
