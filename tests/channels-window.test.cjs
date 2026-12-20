const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname, '../src/wechat_cli/backends/macos/assets/channels-window.js'), 'utf8');
const {compose, openPostingLink, waitForComposer} = vm.runInNewContext(code + '\n({compose, openPostingLink, waitForComposer})');

test('opens only a verified File Transfer link and requests quick login once', () => {
  const name = 'File Transfer', url = 'https://channels.weixin.qq.com/platform/post/create';
  const clicks = [];
  const ui = {
    read: () => ({rows: [{text: name, x: 125, y: 90}, {text: url, left: 410}]}),
    click: r => clicks.push(r.text), inChat: n => clicks.includes(n), hasPostingLink: () => false,
  };
  assert.throws(() => openPostingLink(ui, name), /link/);
  assert.deepEqual(clicks, [name]);
  ui.hasPostingLink = () => true;
  openPostingLink(ui, name);
  let reads = 0;
  ui.wait = () => {};
  ui.read = () => {
    if (++reads === 2) throw new Error('focus');
    return {rows: (reads < 4 ? ['登录视频号助手', '微信快捷登录'] : ['视频描述']).map(text => ({text}))};
  };
  waitForComposer(ui);
  assert.deepEqual(clicks, [name, url, '微信快捷登录']);
});

function fixture({draft = false, processing = false, changed = false, disabled = false, dialog = false, agreed = true} = {}) {
  const request = {title: 'Demo', description: 'Sample Video', videoPath: '/tmp/sample.mp4',
    options: {declareOriginal: true}, post: true, waitSeconds: 0};
  let location = true, menu = false, caption = draft ? 'Draft' : '添加描述', title = '填写短标题';
  let attached = false, scrolled = false, checked = false, terms = false;
  const events = [];
  const row = (text, x, y) => ({text, x, y, width: 80, left: x - 40});
  const ui = {
    read() {
      const rows = [row('视频描述', 590, 140), row(changed && attached ? 'Different' : caption, 705, 150),
        row('短标题①', 590, 300), row(title, 705, 300), row('位置', 578, 410),
        row('声明原创', 590, 745), row('声明后，作品将展示原创标记', 823, 736),
        row('定时发表', 590, 665), row('不定时', 689, 665)];
      if (menu || !location) rows.push(row('不显示位置', 690, 410));
      if (!attached) rows.push(row('支持上传8小时以内、', 330, 360));
      else rows.push(row('封面预览', 590, 90), row(processing ? '取消上传' : '删除', 330, 320));
      if (!attached || scrolled) rows.push(row('保存草稿', 645, 940), row('手机预览', 790, 940), row('发表', 920, 940));
      if (terms) rows.push(row('原创权益', 315, 400), row('我已阅读并同意《原创声明须知》和《使用条款》', 520, 520),
        row('取消', 610, 600), row('声明原创', 740, 600));
      return {rows, height: 1056, orange(p, dx) {
        if (p.text === '发表') return attached && !disabled;
        if (p.text === '定时发表') return true;
        if (terms) return agreed && (p.text.includes('使用条款') || p.text === '声明原创');
        return p.x + dx === 657 && p.y === 736 && checked;
      }};
    },
    click(p, dx) {
      events.push(p.text || 'checkbox');
      if (terms && p.text?.includes('使用条款') && p.x + dx === p.left + 10) agreed = !agreed;
      if (p.text === '位置') menu = true;
      if (p.text === '不显示位置') location = menu = false;
      if (!p.text) { terms = dialog; checked = !dialog; }
      if (p.text === '声明原创') { checked = true; terms = false; }
    },
    fill(p, text) {
      if (p.text === '添加描述') caption = text;
      else if (p.text === '填写短标题') title = text;
      else assert.fail('Overwriting a draft');
    },
    pick(file) { assert.equal(file, request.videoPath); attached = true; events.push('pick'); },
    scroll() { scrolled = true; },
    submit(p) { assert.equal(p.text, '发表'); events.push('submit'); },
  };
  return {request, events, run: () => compose(ui, request)};
}

test('selects the local MP4, hides location and submits once after explicit consent', () => {
  const f = fixture({dialog: true});
  f.request.options.acceptOriginalityTerms = true;
  assert.equal(f.run().status, 'submission_requested');
  assert.deepEqual(f.events.slice(-4), ['pick', 'checkbox', '声明原创', 'submit']);
  assert.ok(f.events.includes('不显示位置'));
});

test('checks an initially empty agreement box only with explicit terms consent', () => {
  const f = fixture({dialog: true, agreed: false});
  f.request.options.acceptOriginalityTerms = true;
  assert.equal(f.run().status, 'submission_requested');
  assert.match(f.events.at(-3), /使用条款/);
  assert.deepEqual(f.events.slice(-2), ['声明原创', 'submit']);
});

test('default declaration stops for terms; opt-out and draft do not confirm or publish', () => {
  const f = fixture({dialog: true});
  assert.equal(f.run().status, 'action_required');
  assert.equal(f.events.at(-1), 'checkbox');
  const draft = fixture();
  draft.request.post = draft.request.options.declareOriginal = false;
  assert.equal(draft.run().status, 'ready');
  assert.equal(draft.events.at(-1), 'pick');
});

test('refuses existing drafts, incomplete uploads, changed captions and disabled Publish', () => {
  for (const flag of ['draft', 'processing', 'changed', 'disabled']) {
    const f = fixture({[flag]: true});
    if (flag === 'processing') assert.equal(f.run().status, 'processing');
    else assert.throws(f.run, /form|composer/);
    assert.ok(!f.events.includes('submit'));
    if (flag === 'draft') assert.deepEqual(f.events, []);
  }
});
