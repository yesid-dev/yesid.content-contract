# @yesid/content-contract

One description of what a site owner can edit. Write it once with Zod and you get the TypeScript types, the build checks and the [Sveltia CMS](https://sveltiacms.app) fields from the same file.

It checks structure only: a required text can't be blank, a misspelled field is refused, and a list the layout depends on keeps its size. It never limits what the owner says.

## Install

Releases are tarballs on GitHub, not on npm. Pin the exact version, and install Zod yourself so the project keeps a single copy:

```sh
bun add -E zod https://github.com/yesid-dev/yesid.content-contract/releases/download/v0.7.0/yesid-content-contract-0.7.0.tgz
```

The package ships TypeScript source, so your `tsconfig.json` needs `allowImportingTsExtensions`. It is meant for build scripts, tests and `import type`. If you import it at runtime through Vite's server build, list it in `ssr.noExternal`.

## Use

```ts
import { z } from 'zod';
import { cmsConfig, group, line, list, paragraph } from '@yesid/content-contract';

export const siteText = z.strictObject({
  hero: group('Top of page', { title: line('Title'), intro: paragraph('Introduction') }, false),
  // The layout has room for exactly three, so the CMS locks adding, removing and reordering.
  steps: list('Steps', z.strictObject({ title: line('Title'), body: paragraph('Text') }), { count: 3 })
});

export type SiteText = z.infer<typeof siteText>;

export const config = cmsConfig({
  repo: 'owner/site',
  loginOrigin: 'https://login.example.com',
  siteSlug: 'site',
  locales: ['fr', 'en'],
  defaultLocale: 'fr',
  singletons: [{ name: 'site-text', label: 'Site text', file: 'src/lib/content/{{locale}}.json', contract: siteText }]
});
```

Write `config` to YAML in a build script, with `Bun.YAML.stringify(config, null, 2)` for example, and check in a test that the committed file still matches.

## Builders

Each takes a label first. All accept `hint` and `shared`: one value for every language, edited in the default one.

| Builder | Rule | Other options |
| --- | --- | --- |
| `line`, `paragraph`, `richText` | Not blank | `readonly` |
| `optionalLine`, `optionalParagraph` | May be empty | `readonly` |
| `choice(label, choices)` | One of the declared keys | |
| `optionalChoice(label, choices)` | One of the declared keys, or empty | |
| `toggle` | On or off | `initial` |
| `wholeNumber` | No decimals | `min`, `max` |
| `date` | A real `YYYY-MM-DD` date | |
| `image` | Not blank, unless `optional`. Photo formats only | `optional` |
| `group(label, shape)` | Unknown fields are refused | `collapsed`, `summary` |
| `optionalGroup(label, shape)` | The same, or left out | `collapsed`, `summary` |
| `list(label, item)` | At least one item, unless `optional`; exactly `count` items when set | `count`, `optional`, `summary`, `labelSingular` |

## Other exports

- `cmsConfig(input)`: the whole CMS configuration, for a site edited through the [yesid.login](https://github.com/yesid-dev/yesid.login) service. It throws on a setup that would only fail later, such as a path the service can't save.
- `contractFields(contract)`: only the CMS fields, for a configuration you build yourself.
- `canonicalJson(contract, text)`: a content file rewritten in the contract's order, which is the order the CMS saves in.
- `LOGIN_RULES`: what the service accepts, for its own tests.

## Documentation

[Architecture](https://yesid-dev.notion.site/4113e863069081a0a0a2d6e6e00b1f63): how the package works, how a site uses it, and how releases are cut and proven.

## License

MIT
