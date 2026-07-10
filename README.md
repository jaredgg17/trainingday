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

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Database migrations

The schema lives in versioned SQL files under `db/migrations/NNNN_*.sql` (idempotent DDL).
Apply any pending migrations with:

```bash
npm run db:migrate
```

It reads `DATABASE_URL` from `.env` / `.env.local`, runs each unapplied file inside its
own transaction, and records it in the `schema_migrations` table. Re-running is safe.
The Fase 2 tables (`exercise_weight_logs`, `weekly_contracts`, `user_badges`) ship in
`db/migrations/0007_progression.sql`.

Migration `0008_user_profile.sql` adds user identity columns to `users`
(`first_name`, `last_name`, `display_id` — un ID público único de 6 dígitos —
y `avatar_url`), y rellena `display_id` para los usuarios existentes.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
