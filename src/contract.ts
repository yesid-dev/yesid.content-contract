/**
 * The builders for a Content Contract: one description of what a site owner can edit, which gives
 * the code its types, the build its checks and the CMS its fields. They check structure only. What
 * the owner chooses to say is theirs, so no builder limits length or wording.
 */
import { z } from 'zod';

export interface FieldMeta {
  label: string;
  hint?: string;
  widget: 'string' | 'text' | 'richtext' | 'image' | 'datetime' | 'select' | 'object' | 'list';
  /** The owner may leave it empty. */
  optional?: boolean;
  /** Shown in the CMS without allowing edits, for operator-managed settings. */
  readonly?: boolean;
  /** The layout depends on this many items, so the CMS locks adding, removing and reordering. */
  count?: number;
  /** Starts closed in the CMS, to keep long forms readable. */
  collapsed?: boolean;
  /** One value for every language, edited in the default one. */
  shared?: boolean;
  /** Readable row template for collapsed list or object items, such as `{{title}} ({{date}})`. */
  summary?: string;
  /** Singular button label for a list, so the CMS says "+ Add Question" instead of "+ Add Questions". */
  labelSingular?: string;
  /** Passed to the CMS field as they are. */
  options?: Record<string, unknown>;
}

export interface TextFieldOptions {
  hint?: string;
  shared?: boolean;
  readonly?: boolean;
}

export interface ChoiceFieldOptions {
  hint?: string;
  shared?: boolean;
  optional?: boolean;
}

export interface GroupOptions {
  collapsed?: boolean;
  optional?: boolean;
  hint?: string;
  summary?: string;
}

export interface ListOptions {
  count?: number;
  optional?: boolean;
  hint?: string;
  summary?: string;
  labelSingular?: string;
}

const withMeta = <T extends z.ZodType>(schema: T, meta: FieldMeta): T => schema.meta(meta as unknown as Record<string, unknown>) as T;

const normalizeTextOptions = (hintOrOptions?: string | TextFieldOptions): TextFieldOptions =>
  typeof hintOrOptions === 'string' ? { hint: hintOrOptions } : (hintOrOptions ?? {});

const required = z.string().refine((value) => value.trim().length > 0, 'This text cannot be empty');

export const line = (label: string, hintOrOptions?: string | TextFieldOptions) => {
  const { hint, shared, readonly: isReadonly } = normalizeTextOptions(hintOrOptions);
  return withMeta(required, { label, hint, shared, readonly: isReadonly, widget: 'string' });
};

export const optionalLine = (label: string, hintOrOptions?: string | TextFieldOptions) => {
  const { hint, shared, readonly: isReadonly } = normalizeTextOptions(hintOrOptions);
  return withMeta(z.string().default(''), { label, hint, shared, readonly: isReadonly, widget: 'string', optional: true });
};

export const paragraph = (label: string, hintOrOptions?: string | TextFieldOptions) => {
  const { hint, shared, readonly: isReadonly } = normalizeTextOptions(hintOrOptions);
  return withMeta(required, { label, hint, shared, readonly: isReadonly, widget: 'text' });
};

export const optionalParagraph = (label: string, hintOrOptions?: string | TextFieldOptions) => {
  const { hint, shared, readonly: isReadonly } = normalizeTextOptions(hintOrOptions);
  return withMeta(z.string().default(''), { label, hint, shared, readonly: isReadonly, widget: 'text', optional: true });
};

export const richText = (label: string, hintOrOptions?: string | TextFieldOptions) => {
  const { hint, shared, readonly: isReadonly } = normalizeTextOptions(hintOrOptions);
  return withMeta(required, { label, hint, shared, readonly: isReadonly, widget: 'richtext' });
};

/** A fixed set of labeled options so owners pick a choice instead of typing accent-sensitive codes. */
export const choice = <const V extends string>(
  label: string,
  choices: Record<V, string>,
  options: { hint?: string; shared?: boolean } = {}
) => {
  const entries = Object.entries(choices) as [V, string][];
  if (entries.length === 0) throw new Error(`The choice "${label}" needs at least one option`);
  const values = entries.map(([value]) => value) as [V, ...V[]];
  return withMeta(z.enum(values), {
    label,
    hint: options.hint,
    shared: options.shared,
    widget: 'select',
    options: { options: entries.map(([value, choiceLabel]) => ({ value, label: choiceLabel })) }
  });
};

export const optionalChoice = <const V extends string>(
  label: string,
  choices: Record<V, string>,
  options: { hint?: string; shared?: boolean } = {}
) => {
  const entries = Object.entries(choices) as [V, string][];
  if (entries.length === 0) throw new Error(`The choice "${label}" needs at least one option`);
  const allowed = new Set<string>(entries.map(([value]) => value));
  const schema = z
    .string()
    .default('')
    .refine((value) => value === '' || allowed.has(value), `Expected one of: ${[...allowed].join(', ')}`);
  return withMeta(schema, {
    label,
    hint: options.hint,
    shared: options.shared,
    optional: true,
    widget: 'select',
    options: { options: entries.map(([value, choiceLabel]) => ({ value, label: choiceLabel })) }
  });
};

/** Photo formats the CMS converts on upload. SVG and animated GIF would stay as they are. */
const PHOTO_FORMATS = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif';

export const image = (label: string, { hint, optional, shared }: { hint?: string; optional?: boolean; shared?: boolean } = {}) =>
  withMeta(optional ? z.string().default('') : required, { label, hint, widget: 'image', optional, shared, options: { accept: PHOTO_FORMATS } });

/** A calendar date, stored as YYYY-MM-DD so it reads the same in every time zone. */
export const date = (label: string, { hint, shared }: { hint?: string; shared?: boolean } = {}) =>
  withMeta(z.iso.date(), { label, hint, widget: 'datetime', shared, options: { format: 'YYYY-MM-DD', time_format: false } });

export const group = <Shape extends z.ZodRawShape>(
  label: string,
  shape: Shape,
  collapsedOrOptions: boolean | GroupOptions = true
) => {
  const opts: GroupOptions = typeof collapsedOrOptions === 'boolean' ? { collapsed: collapsedOrOptions } : collapsedOrOptions;
  return withMeta(z.strictObject(shape), {
    label,
    widget: 'object',
    collapsed: opts.collapsed ?? true,
    optional: opts.optional,
    hint: opts.hint,
    summary: opts.summary
  });
};

/**
 * An optional object group (such as per-page SEO overrides): starts collapsed with `required: false`
 * in Sveltia CMS (no misleading red asterisk) and parses cleanly when omitted, `null`, or empty.
 */
export const optionalGroup = <Shape extends z.ZodRawShape>(
  label: string,
  shape: Shape,
  collapsedOrOptions: boolean | Omit<GroupOptions, 'optional'> = true
) => {
  const opts: Omit<GroupOptions, 'optional'> =
    typeof collapsedOrOptions === 'boolean' ? { collapsed: collapsedOrOptions } : collapsedOrOptions;
  const schema = z.preprocess((value) => (value === null ? undefined : value), z.strictObject(shape).optional());
  return withMeta(schema, {
    label,
    widget: 'object',
    collapsed: opts.collapsed ?? true,
    optional: true,
    hint: opts.hint,
    summary: opts.summary
  });
};

export const list = <Item extends z.ZodType>(label: string, item: Item, options: ListOptions = {}) => {
  const { count, optional, hint, summary, labelSingular } = options;
  // One needs exactly `count` items and the other allows none, so a field could not honestly say both.
  if (count !== undefined && optional) throw new Error(`The list "${label}" cannot be both a fixed size and optional`);
  const schema = count === undefined ? (optional ? z.array(item) : z.array(item).min(1)) : z.array(item).length(count);
  return withMeta(schema, { label, widget: 'list', count, optional, hint, summary, labelSingular });
};

/** A content file rewritten in the contract's order, which is the order the CMS saves it in. */
export const canonicalJson = (contract: z.ZodType, text: string): string => `${JSON.stringify(contract.parse(JSON.parse(text)), null, 2)}\n`;
