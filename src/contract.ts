/**
 * The builders for a Content Contract: one description of what a site owner can edit, which gives
 * the code its types, the build its checks and the CMS its fields. They check structure only. What
 * the owner chooses to say is theirs, so no builder limits length or wording.
 */
import { z } from 'zod';

export interface FieldMeta {
  label: string;
  hint?: string;
  widget: 'string' | 'text' | 'richtext' | 'image' | 'datetime' | 'select' | 'boolean' | 'number' | 'object' | 'list';
  /** The owner may leave it empty. */
  optional?: boolean;
  /** Shown in the CMS without allowing edits, for operator-managed settings. */
  readonly?: boolean;
  /** The layout depends on this many items, so the CMS locks adding, removing and reordering. */
  count?: number;
  /** Starts closed in the CMS, to keep long forms readable. */
  collapsed?: boolean;
  /** One value for every language, edited in the default one. On a group or a list, so is everything inside. */
  shared?: boolean;
  /** Readable row template for a collapsed list or group, such as `{{title}} ({{date}})`. */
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
}

export interface ToggleOptions {
  hint?: string;
  shared?: boolean;
  /** The value of a new entry, and of content without the field. Off unless set. */
  initial?: boolean;
}

export interface WholeNumberOptions {
  hint?: string;
  shared?: boolean;
  min?: number;
  max?: number;
}

export interface GroupOptions {
  collapsed?: boolean;
  hint?: string;
  shared?: boolean;
  summary?: string;
}

export interface ListOptions {
  count?: number;
  optional?: boolean;
  hint?: string;
  shared?: boolean;
  summary?: string;
  labelSingular?: string;
}

/** What the CMS saves for a field left empty. */
const EMPTY: Record<FieldMeta['widget'], unknown> = {
  string: '',
  text: '',
  richtext: '',
  image: '',
  datetime: '',
  select: '',
  boolean: false,
  number: null,
  object: null,
  list: []
};

/** The schema alone decides whether a field is optional, so the build and the CMS cannot disagree about it. */
const describe = <T extends z.ZodType>(schema: T, meta: Omit<FieldMeta, 'optional'>): T =>
  schema.meta({ ...meta, optional: schema.safeParse(EMPTY[meta.widget]).success }) as T;

const required = z.string().refine((value) => value.trim().length > 0, 'This text cannot be empty');
const anyText = z.string().default('');

const textBuilder =
  <T extends z.ZodType>(widget: FieldMeta['widget'], schema: T) =>
  (label: string, hintOrOptions: string | TextFieldOptions = {}): T =>
    describe(schema, { ...(typeof hintOrOptions === 'string' ? { hint: hintOrOptions } : hintOrOptions), label, widget });

export const line = textBuilder('string', required);
export const optionalLine = textBuilder('string', anyText);
export const paragraph = textBuilder('text', required);
export const optionalParagraph = textBuilder('text', anyText);
export const richText = textBuilder('richtext', required);

function choicesOf<V extends string>(label: string, choices: Record<V, string>) {
  const entries = Object.entries(choices) as [V, string][];
  if (entries.length === 0) throw new Error(`The choice "${label}" needs at least one option`);
  return {
    values: entries.map(([value]) => value) as [V, ...V[]],
    options: { options: entries.map(([value, choiceLabel]) => ({ value, label: choiceLabel })) }
  };
}

/** A fixed set of labeled options so owners pick a choice instead of typing accent-sensitive codes. */
export const choice = <const V extends string>(label: string, choices: Record<V, string>, { hint, shared }: ChoiceFieldOptions = {}) => {
  const { values, options } = choicesOf(label, choices);
  return describe(z.enum(values), { label, hint, shared, widget: 'select', options });
};

export const optionalChoice = <const V extends string>(label: string, choices: Record<V, string>, { hint, shared }: ChoiceFieldOptions = {}) => {
  const { values, options } = choicesOf(label, choices);
  // `never`, because TypeScript cannot see that a generic list of values contains ''.
  return describe(z.enum(['', ...values]).default('' as never), { label, hint, shared, widget: 'select', options });
};

/** Photo formats the CMS converts on upload. SVG and animated GIF would stay as they are. */
const PHOTO_FORMATS = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif';

export const image = (label: string, { hint, optional, shared }: { hint?: string; optional?: boolean; shared?: boolean } = {}) =>
  describe(optional ? anyText : required, { label, hint, widget: 'image', shared, options: { accept: PHOTO_FORMATS } });

/** A calendar date, stored as YYYY-MM-DD so it reads the same in every time zone. */
export const date = (label: string, { hint, shared }: { hint?: string; shared?: boolean } = {}) =>
  describe(z.iso.date(), { label, hint, widget: 'datetime', shared, options: { format: 'YYYY-MM-DD', time_format: false } });

/** An on/off switch, such as whether an item shows on the site. */
export const toggle = (label: string, { hint, shared, initial = false }: ToggleOptions = {}) =>
  describe(z.boolean().default(initial), { label, hint, widget: 'boolean', shared, options: { default: initial } });

/** A number without decimals, such as a radius in kilometres. */
export const wholeNumber = (label: string, { hint, shared, min, max }: WholeNumberOptions = {}) => {
  const [lowest, highest] = [min ?? Number.MIN_SAFE_INTEGER, max ?? Number.MAX_SAFE_INTEGER];
  if (!Number.isSafeInteger(lowest) || !Number.isSafeInteger(highest) || lowest > highest) {
    throw new Error(`The number "${label}" needs whole limits, with min no higher than max`);
  }
  const limits = { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) };
  return describe(z.int().min(lowest).max(highest), { label, hint, widget: 'number', shared, options: { value_type: 'int', ...limits } });
};

const describeGroup = <T extends z.ZodType>(schema: T, label: string, collapsedOrOptions: boolean | GroupOptions): T =>
  describe(schema, { ...(typeof collapsedOrOptions === 'boolean' ? { collapsed: collapsedOrOptions } : collapsedOrOptions), label, widget: 'object' });

export const group = <Shape extends z.ZodRawShape>(label: string, shape: Shape, collapsedOrOptions: boolean | GroupOptions = true) =>
  describeGroup(z.strictObject(shape), label, collapsedOrOptions);

/** A group the owner may leave out, such as a page's search overrides. The CMS saves `null` for it, which is kept as it is. */
export const optionalGroup = <Shape extends z.ZodRawShape>(label: string, shape: Shape, collapsedOrOptions: boolean | GroupOptions = true) =>
  describeGroup(z.strictObject(shape).nullish(), label, collapsedOrOptions);

export const list = <Item extends z.ZodType>(label: string, item: Item, { count, optional, hint, shared, summary, labelSingular }: ListOptions = {}) => {
  // One needs exactly `count` items and the other allows none, so a field could not honestly say both.
  if (count !== undefined && optional) throw new Error(`The list "${label}" cannot be both a fixed size and optional`);
  if (count !== undefined && (!Number.isSafeInteger(count) || count < 1)) throw new Error(`The list "${label}" needs a whole number of items`);
  const schema = count === undefined ? (optional ? z.array(item) : z.array(item).min(1)) : z.array(item).length(count);
  return describe(schema, { label, widget: 'list', count, hint, shared, summary, labelSingular });
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` with its keys in the order of `parsed`, the same content read through its contract. */
function inOrderOf(parsed: unknown, value: unknown): unknown {
  if (Array.isArray(value) && Array.isArray(parsed)) return value.map((item, index) => inOrderOf(parsed[index], item));
  if (!isRecord(value) || !isRecord(parsed)) return value;
  const known = new Set(Object.keys(parsed).filter((key) => Object.hasOwn(value, key)));
  const others = Object.entries(value).filter(([key]) => !known.has(key));
  return Object.fromEntries([...[...known].map((key) => [key, inOrderOf(parsed[key], value[key])]), ...others]);
}

/**
 * A content file rewritten in the contract's order, which is the order the CMS saves it in. It throws on content the contract
 * refuses, and adds, drops or changes nothing: an owner who had the editor open while a field was added saves a file without it.
 */
export const canonicalJson = (contract: z.ZodType, text: string): string => {
  const content: unknown = JSON.parse(text);
  return `${JSON.stringify(inOrderOf(contract.parse(content), content), null, 2)}\n`;
};
