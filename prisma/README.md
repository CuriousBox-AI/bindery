# Database

The schema is split across `prisma/schema/*.prisma`. Migrations live in
`prisma/migrations` and are applied automatically when the app container
starts (`prisma migrate deploy`).

To change the schema during development:

```sh
# edit prisma/schema/*.prisma, then
npx prisma migrate dev --name describe_your_change
```
