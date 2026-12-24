# Reference

Four lists made from the code, so they cannot quietly go out of date.

| Page | What it lists |
| --- | --- |
| [API addresses](API-ROUTES.md) | Every address the API answers, who may call it and the file that answers |
| [Web pages](WEB-PAGES.md) | Every page of the web app |
| [Settings](SETTINGS.md) | Every environment setting, what it does and what reads it |
| [Database tables](DATABASE-TABLES.md) | Every table and column, the migration that made it and what it points to |

**Do not edit these four by hand.** After changing a controller, a page, a setting or a migration, run:

```bash
node scripts/docs/generate-reference.mjs
```

It needs `pnpm install` first and takes a few seconds. No server, network or secret is used: the tables come from an empty database it builds in memory from the migrations. [The documents check](../../scripts/test/docs.test.mjs) refuses a pull request whose lists are out of date.

What the lists do not say: how a request behaves ([API contract](../API-CONTRACT.md)), how the tables fit together ([database design](../DATABASE.md)), and the settings staff change in Admin, which are rows in the database.
