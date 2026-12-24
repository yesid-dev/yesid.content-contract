/** Turns a Content Contract into the configuration Sveltia CMS reads. Meant for build time. */
import { z } from 'zod';
import type { FieldMeta } from './contract.ts';
import { LOGIN_RULES, isSiteSlug } from './login.ts';

export interface CmsField {
  name: string;
  label: string;
  widget: string;
  i18n: true | 'duplicate';
  [option: string]: unknown;
}

/** One JSON file per language, such as the text of the site. */
export interface ContentFile {
  name: string;
  label: string;
  /** Path from the repository root, directly in `src/lib/content`, with `{{locale}}` where the language goes. */
  file: string;
  contract: z.ZodObject;
}

/** A folder people can add entries to, such as a blog. Each language of an entry is one Markdown file. */
export interface ContentFolder<Contract extends z.ZodObject = z.ZodObject> {
  name: string;
  label: string;
  labelSingular?: string;
  /** A Material Symbols name. */
  icon?: string;
  /** Entry list summary template, such as `{{title}} ({{date}})`. */
  summary?: string;
  sortableFields?: readonly string[];
  /** Path from the repository root: `src/lib/content/` and one lowercase name. */
  folder: string;
  contract: Contract;
  /**
   * The field a new entry's file name is made from, once, when it is first saved. The editor uses `title`
   * when there is one; without either, it names the file with a random code, which a site may use as an address.
   */
  identifierField?: Extract<keyof Contract['shape'], string>;
}

/** Several content files under one name in the CMS sidebar, such as a site's pages. */
export interface ContentFileGroup {
  name: string;
  label: string;
  /** A Material Symbols name. */
  icon?: string;
  files: readonly ContentFile[];
}

export interface CmsConfigInput {
  /** `owner/name` of the site's repository. */
  repo: string;
  /** The login service every CMS request goes through. */
  loginOrigin: string;
  /** This site's name on the login service, as in `login.example.com/<siteSlug>/`. */
  siteSlug: string;
  /** Live site origin, shown as a link in Sveltia's header (`site_url` and `display_url`). */
  siteUrl?: string;
  locales: readonly string[];
  defaultLocale: string;
  singletons?: readonly ContentFile[];
  fileGroups?: readonly ContentFileGroup[];
  // `any`, so a folder typed against its own contract fits: `identifierField` makes the type invariant. cmsConfig checks the name.
  collections?: readonly ContentFolder<any>[];
  /** Put addable folders (such as Blog) ahead of file groups in the CMS sidebar. */
  collectionsFirst?: boolean;
  branch?: string;
}

export interface CmsConfig {
  backend: {
    name: 'github';
    repo: string;
    branch: string;
    base_url: string;
    auth_endpoint: string;
    api_root: string;
    graphql_api_root: string;
  };
  site_url?: string;
  display_url?: string;
  media_folder: string;
  public_folder: string;
  slug: typeof PLAIN_SLUGS;
  media_libraries: typeof SAFE_UPLOADS;
  i18n: { structure: 'multiple_files'; locales: string[]; default_locale: string };
  singletons?: CmsFile[];
  collections?: (CmsFileGroup | CmsFolder)[];
}

interface CmsFile {
  name: string;
  label: string;
  file: string;
  format: 'json';
  i18n: true;
  fields: CmsField[];
}

interface CmsFileGroup {
  name: string;
  label: string;
  icon?: string;
  format: 'json';
  i18n: true;
  files: CmsFile[];
}

interface CmsFolder {
  name: string;
  label: string;
  label_singular?: string;
  icon?: string;
  summary?: string;
  sortable_fields?: string[];
  folder: string;
  create: true;
  extension: 'md';
  format: 'yaml-frontmatter';
  i18n: { initial_locales: 'default' };
  fields: CmsField[];
  identifier_field?: string;
}

/** Keeps saved file names plain: an accented name is one a strict login service can refuse. */
const PLAIN_SLUGS = { encoding: 'ascii', clean_accents: true } as const;

/** Renames an upload the same way, and shrinks it while it is still in the browser, so no build step has to. */
const SAFE_UPLOADS = {
  default: {
    config: {
      slugify_filename: true,
      transformations: { raster_image: { format: 'webp', quality: 85, width: 2048, height: 2048 } }
    }
  }
} as const;

/** HTTP or HTTPS and a host, with nothing after it, in any spelling a browser accepts. */
const isOrigin = (value: string): boolean => /^https?:\/\/[^/\\?#@\s]+$/i.test(value) && URL.canParse(value);

function refuseRepeats(names: readonly string[], where: string): void {
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated !== undefined) throw new Error(`The name "${repeated}" is used twice in ${where}`);
}

function checkFilePath({ name, file }: ContentFile, locales: readonly string[]): void {
  // Without it, the CMS keeps every language in one file, under a key per language, even when there is only one.
  if (!file.includes('{{locale}}')) throw new Error(`The file "${name}" needs {{locale}} in its path, "${file}"`);
  for (const locale of locales) {
    const path = file.replaceAll('{{locale}}', locale);
    if (!LOGIN_RULES.paths.file.test(path)) throw new Error(`The login service cannot save "${path}", from the file "${name}": use a JSON file directly in src/lib/content`);
  }
}

function checkFolderPath({ name, folder }: ContentFolder<any>, locales: readonly string[]): void {
  for (const locale of locales) {
    const path = `${folder}/entry.${locale}.md`;
    if (!LOGIN_RULES.paths.entry.test(path)) throw new Error(`The login service cannot save "${path}", from the folder "${name}": use src/lib/content/ and one lowercase name`);
  }
}

/** Refuses a setup that would only fail later, in the editor or on the login service. */
function checkInput({ repo, loginOrigin, siteSlug, siteUrl, locales, defaultLocale, singletons = [], fileGroups = [], collections = [], branch }: CmsConfigInput): void {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`The repository "${repo}" is not owner/name`);
  if (!isOrigin(loginOrigin)) throw new Error(`The login origin "${loginOrigin}" must be only an HTTP or HTTPS origin, like https://login.example.com`);
  if (siteUrl !== undefined && !isOrigin(siteUrl)) throw new Error(`The site URL "${siteUrl}" must be only an HTTP or HTTPS origin, like https://example.com`);
  if (!isSiteSlug(siteSlug)) throw new Error(`The site slug "${siteSlug}" is not valid`);
  if (!locales.includes(defaultLocale)) throw new Error(`The default language "${defaultLocale}" is not in the list of languages`);
  if (branch?.trim() === '') throw new Error('The branch cannot be blank');
  // A group counts by its files. An empty folder counts, because people can add entries to it.
  if (singletons.length + fileGroups.flatMap(({ files }) => files).length + collections.length === 0) {
    throw new Error('The site has nothing to edit: give it singletons, file groups or collections');
  }
  refuseRepeats(singletons.map(({ name }) => name), 'the singletons');
  refuseRepeats([...fileGroups, ...collections].map(({ name }) => name), 'the file groups and collections');
  for (const { label, files } of fileGroups) refuseRepeats(files.map(({ name }) => name), `the group "${label}"`);
  for (const file of [...singletons, ...fileGroups.flatMap(({ files }) => files)]) checkFilePath(file, locales);
  for (const folder of collections) checkFolderPath(folder, locales);
  // Own keys only, so a name like `toString` is not taken for a field.
  for (const { name, contract, identifierField } of collections) {
    if (identifierField !== undefined && !Object.hasOwn(contract.shape, identifierField)) {
      throw new Error(`The identifier field "${identifierField}" is not a field of the folder "${name}"`);
    }
  }
}

const metaOf = (schema: z.ZodType, name: string): FieldMeta => {
  const meta = schema.meta() as unknown as FieldMeta | undefined;
  if (!meta?.label) throw new Error(`The contract field "${name}" has no label`);
  return meta;
};

const fieldsOf = (shape: z.ZodRawShape, shared = false): CmsField[] =>
  Object.entries(shape).map(([name, schema]) => toField(name, schema as z.ZodType, shared));

function groupOf(schema: z.ZodType): z.ZodObject | undefined {
  let inner = schema;
  while (inner instanceof z.ZodOptional || inner instanceof z.ZodNullable) inner = inner.unwrap() as z.ZodType;
  return inner instanceof z.ZodObject ? inner : undefined;
}

const LOCKED = { allow_add: false, allow_remove: false, allow_reorder: false };

/** `inherited` says a group or list around the field is shared. The CMS follows the innermost setting, so every field repeats it. */
function toField(name: string, schema: z.ZodType, inherited = false): CmsField {
  const meta = metaOf(schema, name);
  const { label } = meta;
  const collapsed = meta.collapsed ?? true;
  const element = schema instanceof z.ZodArray ? (schema.element as z.ZodType) : undefined;
  // A list of groups shows each group as a row, so what the group says about itself goes for the list.
  const row = element instanceof z.ZodObject ? (element.meta() as Partial<FieldMeta> | undefined) : undefined;
  const shared = inherited || meta.shared === true || row?.shared === true;
  const i18n = shared ? 'duplicate' : true;
  const hint = meta.hint ?? row?.hint;
  const summary = meta.summary ?? row?.summary;
  const hinted = hint ? { hint } : {};
  const settings = {
    ...(meta.optional ? { required: false } : {}),
    ...(meta.readonly ? { readonly: true } : {}),
    ...(summary ? { summary } : {}),
    ...(meta.labelSingular ? { label_singular: meta.labelSingular } : {}),
    // Cloned, so a builder used twice does not become a YAML anchor.
    ...structuredClone(meta.options)
  };

  if (element) {
    const size = meta.count === undefined ? {} : { min: meta.count, max: meta.count, ...LOCKED };
    const items = element instanceof z.ZodObject ? { fields: fieldsOf(element.shape, shared) } : { field: toField('value', element, shared) };
    return { name, label, widget: 'list', i18n, collapsed, ...settings, ...size, ...items, ...hinted };
  }
  const group = groupOf(schema);
  if (group) return { name, label, i18n, ...hinted, widget: 'object', collapsed, ...settings, fields: fieldsOf(group.shape, shared) };
  return { name, label, i18n, ...hinted, widget: meta.widget, ...settings };
}

const toFile = ({ name, label, file, contract }: ContentFile): CmsFile => ({
  name,
  label,
  file,
  format: 'json',
  i18n: true,
  fields: contractFields(contract)
});

const toGroup = ({ name, label, icon, files }: ContentFileGroup): CmsFileGroup => ({
  name,
  label,
  ...(icon ? { icon } : {}),
  format: 'json',
  i18n: true,
  files: files.map(toFile)
});

const toFolder = ({ name, label, labelSingular, icon, summary, sortableFields, folder, contract, identifierField }: ContentFolder): CmsFolder => ({
  name,
  label,
  ...(labelSingular ? { label_singular: labelSingular } : {}),
  ...(icon ? { icon } : {}),
  ...(summary ? { summary } : {}),
  ...(sortableFields?.length ? { sortable_fields: [...sortableFields] } : {}),
  folder,
  create: true,
  extension: 'md',
  format: 'yaml-frontmatter',
  // An entry may exist in one language. The default still leaves the others one click away.
  i18n: { initial_locales: 'default' },
  fields: contractFields(contract),
  ...(identifierField === undefined ? {} : { identifier_field: identifierField })
});

/** The CMS fields for a contract, in the contract's order. */
export const contractFields = (contract: z.ZodObject): CmsField[] => fieldsOf(contract.shape);

/** A site's whole editor setup. Saves only reach a branch the login service also allows. */
export function cmsConfig(input: CmsConfigInput): CmsConfig {
  checkInput(input);
  const { repo, loginOrigin, siteSlug, siteUrl, locales, defaultLocale, singletons, fileGroups = [], collections = [], collectionsFirst = false } = input;
  const groups = collectionsFirst
    ? [...collections.map(toFolder), ...fileGroups.map(toGroup)]
    : [...fileGroups.map(toGroup), ...collections.map(toFolder)];

  return {
    backend: {
      name: 'github',
      repo,
      branch: input.branch ?? 'main',
      base_url: loginOrigin,
      auth_endpoint: 'auth/popup',
      api_root: `${loginOrigin}/${siteSlug}`,
      graphql_api_root: `${loginOrigin}/${siteSlug}`
    },
    ...(siteUrl ? { site_url: siteUrl, display_url: siteUrl } : {}),
    // The one folder the login service saves uploads in, and its address on the site.
    media_folder: 'static/images/uploads',
    public_folder: '/images/uploads',
    slug: structuredClone(PLAIN_SLUGS),
    media_libraries: structuredClone(SAFE_UPLOADS),
    i18n: { structure: 'multiple_files', locales: [...locales], default_locale: defaultLocale },
    ...(singletons ? { singletons: singletons.map(toFile) } : {}),
    ...(groups.length === 0 ? {} : { collections: groups })
  };
}
