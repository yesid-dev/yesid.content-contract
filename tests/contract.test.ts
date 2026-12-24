import { expect, test } from 'bun:test';
import { z } from 'zod';
import { canonicalJson, choice, contractFields, date, group, image, line, list, optionalChoice, optionalGroup, optionalLine, optionalParagraph, paragraph, richText, toggle, wholeNumber } from '../src/index.ts';

const contract = z.strictObject({
  hero: group('Top of page', {
    title: line('Title'),
    intro: optionalParagraph('Introduction')
  }),
  steps: list('Steps', z.strictObject({ title: line('Title'), body: paragraph('Text') }), { count: 2 }),
  questions: list('Questions', line('Question')),
  notes: list('Notes', line('Note'), { optional: true })
});

const valid = () => ({
  hero: { title: 'Hello', intro: '' },
  steps: [
    { title: 'One', body: 'First' },
    { title: 'Two', body: 'Second' }
  ],
  questions: ['Why?'],
  notes: []
});

test('valid content passes, whatever the words are', () => {
  expect(contract.safeParse(valid()).success).toBe(true);
});

test('a blank required text is refused', () => {
  const content = valid();
  content.hero.title = '   ';
  expect(contract.safeParse(content).success).toBe(false);
});

test('a misspelled or missing field is refused', () => {
  const misspelled = { ...valid(), hero: { title: 'Hello', intro: '', titel: 'x' } };
  expect(contract.safeParse(misspelled).success).toBe(false);

  const { notes: _notes, ...missing } = valid();
  expect(contract.safeParse(missing).success).toBe(false);
});

test('a list the layout depends on keeps its size', () => {
  const content = valid();
  content.steps.pop();
  expect(contract.safeParse(content).success).toBe(false);
});

test('a free list needs at least one item, unless it is optional', () => {
  expect(contract.safeParse({ ...valid(), questions: [] }).success).toBe(false);
  expect(contract.safeParse({ ...valid(), questions: ['a', 'b', 'c'] }).success).toBe(true);
  expect(contract.safeParse({ ...valid(), notes: [] }).success).toBe(true);
});

test('a list cannot be both a fixed size and optional, because the two promise different things', () => {
  expect(() => list('Steps', line('Step'), { count: 2, optional: true })).toThrow('Steps');
  expect(() => list('Steps', line('Step'), { optional: true })).not.toThrow();
});

test('a fixed list may say it is not optional, and a wrapper can pass its options through', () => {
  expect(list('Steps', line('Step'), { count: 1, optional: false }).safeParse(['One']).success).toBe(true);
  const wrapped = (options: { count?: number; optional?: boolean }) => list('Steps', line('Step'), options);
  expect(wrapped({ count: 1 }).safeParse(['One']).success).toBe(true);
});

test('a photo needs a path, unless it is optional', () => {
  expect(image('Photo').safeParse('').success).toBe(false);
  expect(image('Photo').safeParse('/images/uploads/van.webp').success).toBe(true);
  expect(image('Photo', { optional: true }).safeParse('').success).toBe(true);
});

test('a date must be a real calendar date', () => {
  expect(date('Published').safeParse('2026-11-06').success).toBe(true);
  expect(date('Published').safeParse('2026-13-40').success).toBe(false);
  expect(date('Published').safeParse('next week').success).toBe(false);
});

test('rich text cannot be blank', () => {
  expect(richText('Article').safeParse('\n ').success).toBe(false);
  expect(richText('Article').safeParse('# Hello').success).toBe(true);
});

test('canonicalJson rewrites a file in the contract order, so an editor save stays small', () => {
  const shuffled = JSON.stringify({ notes: [], questions: ['Why?'], steps: valid().steps, hero: { intro: '', title: 'Hello' } });
  expect(canonicalJson(contract, shuffled)).toBe(`${JSON.stringify(valid(), null, 2)}\n`);
});

test('canonicalJson only changes the order: a field with a default stays out of a file saved without it', () => {
  const page = z.strictObject({
    title: line('Title'),
    note: optionalLine('Note'),
    questions: list('Questions', group('Question', { active: toggle('Shown', { initial: true }), text: line('Text') }))
  });
  const saved = `${JSON.stringify({ title: 'Home', questions: [{ text: 'Why?' }, { active: false, text: 'How?' }] }, null, 2)}\n`;
  expect(canonicalJson(page, saved)).toBe(saved);
  const shuffled = JSON.stringify({ questions: [{ text: 'Why?' }, { text: 'How?', active: false }], title: 'Home' });
  expect(canonicalJson(page, shuffled)).toBe(saved);
});

test('canonicalJson keeps a key a loose contract ignores, after the ones it knows', () => {
  const loose = z.object({ title: line('Title'), body: line('Body') });
  expect(Object.keys(JSON.parse(canonicalJson(loose, '{"extra":1,"body":"b","title":"a"}')))).toEqual(['title', 'body', 'extra']);
  const odd = '{"title":"a","body":"b","__proto__":{"toString":"kept","a":1}}';
  expect(JSON.stringify(JSON.parse(canonicalJson(loose, odd)))).toBe(odd);
});

test('canonicalJson refuses content the contract refuses', () => {
  expect(() => canonicalJson(contract, JSON.stringify({ ...valid(), extra: true }))).toThrow();
});

test('optionalLine defaults to empty string and accepts any text', () => {
  const schema = z.strictObject({ note: optionalLine('Note') });
  expect(schema.parse({}).note).toBe('');
  expect(schema.parse({ note: 'Hello' }).note).toBe('Hello');
});

test('choice and optionalChoice restrict values to declared keys', () => {
  const tag = choice('Category', { home: 'At home', clinic: 'Clinic' });
  expect(tag.safeParse('home').success).toBe(true);
  expect(tag.safeParse('invalid').success).toBe(false);
  expect(() => choice('Empty', {} as Record<never, string>)).toThrow('Empty');

  const opt = optionalChoice('Topic', { tips: 'Tips', news: 'News' });
  expect(opt.parse(undefined)).toBe('');
  expect(opt.safeParse('').success).toBe(true);
  expect(opt.safeParse('tips').success).toBe(true);
  expect(opt.safeParse('typo').success).toBe(false);
});

test('optionalGroup may be left out, and still refuses a misspelled field', () => {
  const page = z.strictObject({ title: line('Title'), seo: optionalGroup('Search & share', { title: optionalLine('SEO title') }) });
  expect(page.parse({ title: 'Home' }).seo).toBeUndefined();
  expect(page.parse({ title: 'Home', seo: {} }).seo).toEqual({ title: '' });
  expect(page.safeParse({ title: 'Home', seo: { extra: 'nope' } }).success).toBe(false);
});

test('what the CMS saves for an empty optional field passes, and canonicalJson keeps it, so the save publishes', () => {
  const page = z.strictObject({
    note: optionalLine('Note'),
    intro: optionalParagraph('Introduction'),
    topic: optionalChoice('Topic', { tips: 'Tips' }),
    photo: image('Photo', { optional: true }),
    links: list('Links', line('Link'), { optional: true }),
    seo: optionalGroup('Search & share', { title: line('SEO title') })
  });
  const saved = `${JSON.stringify({ note: '', intro: '', topic: '', photo: '', links: [], seo: null }, null, 2)}\n`;
  expect(canonicalJson(page, saved)).toBe(saved);
  expect(contractFields(page).map(({ name, required }) => [name, required])).toEqual(
    ['note', 'intro', 'topic', 'photo', 'links', 'seo'].map((name) => [name, false])
  );
});

test('a field the build refuses empty is one the CMS requires', () => {
  const page = z.strictObject({
    title: line('Title'),
    body: paragraph('Text'),
    article: richText('Article'),
    kind: choice('Kind', { a: 'A' }),
    photo: image('Photo'),
    published: date('Published'),
    links: list('Links', line('Link')),
    steps: list('Steps', line('Step'), { count: 2 }),
    hero: group('Top of page', { note: optionalLine('Note') })
  });
  for (const field of contractFields(page)) expect(field.required).toBeUndefined();
});

test('a toggle always has a value, so the CMS never marks it as required', () => {
  const item = z.strictObject({ active: toggle('Shown on the site', { initial: true }), closed: toggle('Closed') });
  expect(item.parse({})).toEqual({ active: true, closed: false });
  expect(item.safeParse({ active: 'yes' }).success).toBe(false);
  const [active, closed] = contractFields(item);
  expect(active).toEqual({ name: 'active', label: 'Shown on the site', i18n: true, widget: 'boolean', required: false, default: true });
  expect(closed).toMatchObject({ required: false, default: false });
});

test('a whole number refuses decimals, text and an empty field, and keeps to its limits', () => {
  const radius = wholeNumber('Radius', { min: 1, max: 50 });
  for (const value of [0, 51, 2.5, '12', null, undefined]) expect(radius.safeParse(value).success).toBe(false);
  expect(radius.parse(12)).toBe(12);
  expect(wholeNumber('Offset').parse(-3)).toBe(-3);
  const [limited, free] = contractFields(z.strictObject({ radius, offset: wholeNumber('Offset') }));
  expect(limited).toEqual({ name: 'radius', label: 'Radius', i18n: true, widget: 'number', value_type: 'int', min: 1, max: 50 });
  expect(free).toEqual({ name: 'offset', label: 'Offset', i18n: true, widget: 'number', value_type: 'int' });
});

test('limits nothing can meet are an error at once, not when an owner fills the field for the first time', () => {
  for (const limits of [{ min: 10, max: 5 }, { min: 1.5 }, { min: NaN }, { max: Infinity }]) expect(() => wholeNumber('Radius', limits)).toThrow('Radius');
  for (const count of [-1, 0, 1.5, NaN]) expect(() => list('Steps', line('Step'), { count })).toThrow('Steps');
  expect(wholeNumber('Radius', { min: 0, max: 0 }).parse(0)).toBe(0);
});

test('choices keep their values as types', () => {
  const topic: '' | 'tips' | 'news' = optionalChoice('Topic', { tips: 'Tips', news: 'News' }).parse('tips');
  const kind: 'home' | 'clinic' = choice('Kind', { home: 'At home', clinic: 'Clinic' }).parse('home');
  expect([topic, kind]).toEqual(['tips', 'home']);
});
