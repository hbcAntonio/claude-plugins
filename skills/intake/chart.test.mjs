import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkChart, renderChart } from './chart.mjs';

const box = (id, more) => ({ id, name: id, status: 'built', ...more });
const chart = () => ({ name: 'Shop', pages: [
  { id: 'main', name: 'Overview', rows: [{ flow: true, boxes: [box('cart', { page: 'pay', try: true }), box('list', { status: 'idea' })] }, { boxes: [box('orders', { kind: 'data' })] }], links: [['cart', 'orders', 'saves']] },
  { id: 'pay', name: 'Paying', rows: [{ boxes: [box('card', { status: 'partly' })] }] },
] });
const broken = (change) => { const c = chart(); change(c, c.pages[0]); return checkChart(c).join('\n'); };

test('a good chart has no problems', () => assert.deepEqual(checkChart(chart()), []));

test('what would make it hard to read is refused', () => {
  assert.match(broken((c, p) => { p.rows[0].boxes[0].line = 'x'.repeat(41); }), /line is 41 characters/);
  assert.match(broken((c, p) => { p.rows[0].boxes[0].status = 'done'; }), /status is one of built, partly, idea, step/);
  assert.match(broken((c, p) => { p.name = 'Page 1'; }), /name it after what it shows/);
  assert.match(broken((c, p) => { p.rows[0].boxes = 'abcdef'.split('').map((i) => box(i)); }), /1 to 5 boxes/);
  assert.match(broken((c, p) => { p.links = [['cart', 'list']]; }), /rows that touch/);
  assert.match(broken((c, p) => { delete p.rows[0].boxes[0].page; }), /page "pay" is opened by exactly one box/);
  assert.match(broken((c, p) => { p.rows[0].boxes[1].page = 'main'; }), /not a sub-page/);
});

test('the page: one key, a way back from a sub-page, names and notes safe to show', () => {
  const c = chart();
  c.name = 'A <b> & "c"';
  c.notes = ['run the tests'];
  const html = renderChart(c);
  assert.equal(html.match(/class="key"/g).length, 1);
  assert.match(html, /Built<\/span><span><i class="partly"><\/i>Partly built<\/span><span><i class="idea"><\/i>Idea<\/span><span><i class="try"><\/i>Try it/);
  assert.doesNotMatch(html.split('</header>')[0], /Just a step/);
  assert.match(html, /<h2><a href="#main">&#8592; Overview<\/a> Paying<\/h2>/);
  assert.match(html, /<a id="b-cart" class="box built try"[^>]+href="#pay">/);
  assert.match(html, /<title>A &lt;b&gt; &amp; &quot;c&quot;: chart<\/title>/);
  assert.match(html, /<details><summary>Notes for agents<\/summary>/);
});
