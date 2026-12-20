// macOS JavaScript for Automation. Only populate a verified empty Chinese composer.
const postingURL = 'https://channels.weixin.qq.com/platform/post/create';

function openPostingLink(ui, name) {
  if (!ui.inChat(name)) {
    const row = one(ui.read().rows, r => r.text === name && r.x < 290 && r.y > 52, 'link');
    ui.click(row);
  }
  requireState(ui.inChat(name) && ui.hasPostingLink(), 'link');
  const link = one(ui.read().rows, r => r.text === postingURL && r.left > 300, 'link');
  requireState(ui.inChat(name) && ui.hasPostingLink(), 'link');
  ui.click(link);
}

function waitForComposer(ui) {
  let loginRequested = false;
  for (let i = 0; i < 45; i++) {
    ui.wait(0.7);
    let page;
    try { page = ui.read(); } catch (error) {
      // A native authorization dialog temporarily takes focus. Never click it.
      if (error.message === 'composer' || (loginRequested && error.message === 'focus')) continue;
      throw error;
    }
    if (page.rows.some(r => r.text === '视频描述')) return;
    if (!loginRequested && page.rows.some(r => r.text === '登录视频号助手')) {
      ui.click(one(page.rows, r => r.text === '微信快捷登录', 'composer'));
      loginRequested = true;
    }
  }
  throw new Error('composer');
}
function requireState(ok, code = 'form') {
  if (!ok) throw new Error(code);
}

function one(rows, match, code) {
  const found = rows.filter(match);
  requireState(found.length === 1, code);
  return found[0];
}

function compose(ui, request) {
  const {title, description, options = {}, post} = request;
  const original = options.declareOriginal === true;
  let page = ui.read();
  const label = text => one(page.rows, row => row.text === text);
  const has = text => page.rows.some(row => row.text === text);
  const refreshed = () => { page = ui.read(); };
  const titleField = () => one(page.rows, r => r.text.startsWith('填写短标题'));
  const videoTile = () => one(page.rows, r => /^支持上传\s*8\s*小时/.test(r.text), 'composer');
  const checkText = () => {
    const field = label('视频描述');
    const short = one(page.rows, r => r.text.startsWith('短标题'));
    for (const [anchor, text] of [[field, description], [short, title]]) {
      one(page.rows, r => r.x > anchor.x + 40 && Math.abs(r.y - anchor.y) < 28 && r.text === text);
    }
    label('不显示位置');
  };
  videoTile();
  label('添加描述');
  titleField();
  label('视频描述');
  if (!has('保存草稿') && !has('发表')) {
    ui.scroll(label('位置'), Math.max(0, label('视频描述').y - 110));
    refreshed();
    videoTile();
    label('添加描述');
    titleField();
    label('视频描述');
  }
  label('保存草稿');
  requireState(!has('删除') && !has('取消上传') && !page.orange(label('发表'), -40, 0), 'composer');
  if (!has('不显示位置')) {
    ui.click(label('位置'), 138, 0);
    refreshed();
    ui.click(label('不显示位置'));
    refreshed();
    label('不显示位置');
  }
  ui.fill(label('添加描述'), description);
  refreshed();
  ui.fill(titleField(), title);
  refreshed();
  checkText();
  ui.click(videoTile(), 0, -35);
  ui.pick(request.videoPath);
  const deadline = Date.now() + request.waitSeconds * 1000;
  do {
    refreshed();
    if (has('删除') && has('封面预览') && !has('取消上传')) break;
    if (Date.now() >= deadline) return {status: 'processing'};
    ui.wait(0.7);
  } while (true);
  checkText();
  // Vision sometimes merges the checkmark with the text. Use the fixed label
  // column for x and the first line of the wrapping explanation for y.
  const checkbox = () => {
    const line = one(page.rows, r => r.text.includes('声明后') && r.text.includes('原创标记'));
    const anchor = label('声明原创');
    requireState(Math.abs(line.y - anchor.y) < 20);
    return {x: anchor.x + 67, y: line.y};
  };
  const checked = () => page.orange(checkbox(), 0, 0);
  if (checked() !== original) {
    ui.click(checkbox());
    refreshed();
  }
  if (has('原创权益')) {
    if (!original || options.acceptOriginalityTerms !== true) {
      return {status: 'action_required', reason: 'originality_terms'};
    }
    const agreement = () => {
      label('原创权益');
      const terms = one(page.rows, r => ['我已阅读并同意', '原创声明须知', '使用条款'].every(s => r.text.includes(s)));
      const cancel = label('取消');
      const confirm = one(page.rows, r => r.text === '声明原创' && Math.abs(r.y - cancel.y) < 8);
      requireState(terms.y < confirm.y && confirm.x > cancel.x);
      // Vision merges the checkbox into the beginning of the agreement line.
      return {terms, confirm, dx: 10 - terms.width / 2};
    };
    let {terms, confirm, dx} = agreement();
    if (!page.orange(terms, dx, 0) && !page.orange(confirm, -46, 0)) {
      ui.click(terms, dx, 0);
      refreshed();
      ({terms, confirm, dx} = agreement());
    }
    if (!page.orange(terms, dx, 0) || !page.orange(confirm, -46, 0)) {
      return {status: 'action_required', reason: 'originality_terms'};
    }
    ui.click(confirm);
    refreshed();
  }
  requireState(!has('原创权益') && checked() === original);
  if (!has('发表')) {
    ui.scroll(label('位置'), Math.max(80, page.height * 0.2));
    refreshed();
  }
  if (!has('发表') || !has('视频描述')) return {status: 'action_required', reason: 'form_visibility'};
  checkText();
  const publish = label('发表');
  const draft = label('保存草稿');
  const preview = label('手机预览');
  requireState(has('删除') && !has('取消上传') && !has('原创权益') && checked() === original);
  requireState(draft.x < preview.x && preview.x < publish.x &&
    Math.abs(draft.y - publish.y) < 8 && Math.abs(preview.y - publish.y) < 8);
  const timing = label('定时发表');
  requireState(page.rows.some(r => r.text.includes('不定时') && Math.abs(r.y - timing.y) < 8));
  requireState(page.orange(timing, 67, 0) && page.orange(publish, -40, 0) && page.orange(publish, 40, 0));
  if (!post) return {status: 'ready'};
  ui.submit(publish);
  return {status: 'submission_requested'};
}

function ax(element, key) {
  const value = Ref();
  if (element && $.AXUIElementCopyAttributeValue(element, $(key), value) === 0) {
    return ObjC.castRefToObject(value[0]);
  }
}

function descendants(root, match) {
  const pending = [root];
  for (let i = 0; i < pending.length && i < 1500; i++) {
    const node = pending[i];
    if (match(node)) return node;
    const children = ax(node, 'AXChildren');
    if (children) for (let j = 0; j < children.count; j++) pending.push(children.objectAtIndex(j));
  }
}

function readPage(image, bounds, mainWindow = false) {
  const request = $.VNRecognizeTextRequest.alloc.init;
  request.recognitionLanguages = $(['zh-Hans', 'en-US']);
  request.usesLanguageCorrection = false;
  const handler = $.VNImageRequestHandler.alloc.initWithCGImageOptions(image, $.NSDictionary.alloc.init);
  const requests = $.NSMutableArray.alloc.init;
  requests.addObject(request);
  requireState(handler.performRequestsError(requests, Ref()), 'permission');
  const rows = [];
  for (let i = 0; i < request.results.count; i++) {
    const item = request.results.objectAtIndex(i);
    const {origin, size} = item.boundingBox;
    const left = origin.x * bounds.Width, width = size.width * bounds.Width;
    rows.push({text: ObjC.unwrap(item.topCandidates(1).firstObject.string), left, width,
      x: left + width / 2, y: (1 - origin.y - size.height / 2) * bounds.Height});
  }
  if (!mainWindow) requireState(rows.some(r => r.y < 48 && r.text.includes('视频号助手')), 'composer');
  const bitmap = $.NSBitmapImageRep.alloc.initWithCGImage(image);
  function orange(point, dx, dy) {
    let count = 0;
    for (let x = -5; x <= 5; x += 2) for (let y = -5; y <= 5; y += 2) {
      const c = bitmap.colorAtXY(Math.round((point.x + dx + x) * bitmap.pixelsWide / bounds.Width),
        Math.round((point.y + dy + y) * bitmap.pixelsHigh / bounds.Height));
      if (c.redComponent > 0.87 && c.greenComponent > 0.43 && c.greenComponent < 0.78 && c.blueComponent < 0.4) count++;
    }
    return count >= 17;
  }
  return {rows, orange, height: bounds.Height};
}

function windowUI(request, mainWindow = false) {
  const pid = request.pid, app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
  requireState($.AXIsProcessTrusted(), 'permission');
  requireState(ObjC.unwrap(app.executableURL.path) === request.executable, 'focus');
  const root = $.AXUIElementCreateApplication(pid);
  const wins = ax(root, 'AXWindows'), candidates = [];
  for (let i = 0; wins && i < wins.count; i++) {
    const win = wins.objectAtIndex(i);
    const title = ObjC.unwrap(ax(win, 'AXTitle'));
    if (mainWindow && title === 'WeChat (Window)') throw new Error('composer');
    if (title === (mainWindow ? 'WeChat' : 'WeChat (Window)')) candidates.push(win);
  }
  if (!mainWindow && !candidates.length) throw new Error('missing');
  requireState(candidates.length === 1, 'composer');
  app.activateWithOptions(3);
  delay(0.3);
  requireState($.AXUIElementPerformAction(candidates[0], $('AXRaise')) === 0, 'focus');
  delay(0.3);
  const windows = () => ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0)))
    .filter(w => w.kCGWindowLayer === 0);
  const target = windows().find(w => w.kCGWindowOwnerPID === pid);
  const focused = () => ax(root, 'AXFocusedWindow');
  const isFocused = window => {
    const current = focused();
    return current && $.CFEqual(current, window);
  };
  requireState(target && isFocused(candidates[0]), 'focus');
  const b = target.kCGWindowBounds, id = target.kCGWindowNumber;
  function guard() {
    const current = windows().find(w => w.kCGWindowOwnerPID === pid);
    requireState(app.active && current && current.kCGWindowNumber === id && isFocused(candidates[0]) &&
      ['X','Y','Width','Height'].every(k => current.kCGWindowBounds[k] === b[k]), 'focus');
  }
  function read() {
    guard();
    const image = $.CGWindowListCreateImage($.CGRectNull, 8, id, 1);
    requireState(image && $.CGImageGetWidth(image) > 0, 'permission');
    return readPage(image, b, mainWindow);
  }
  function mouse(point, dx = 0, dy = 0, moveOnly = false) {
    guard();
    const p = $.CGPointMake(b.X + Math.round(point.x + dx), b.Y + Math.round(point.y + dy));
    const first = windows().find(w => {
      const r = w.kCGWindowBounds;
      return r.X <= p.x && p.x < r.X + r.Width && r.Y <= p.y && p.y < r.Y + r.Height;
    });
    requireState(first && first.kCGWindowNumber === id, 'focus');
    for (const type of moveOnly ? [5] : [5, 1, 2]) {
      const event = $.CGEventCreateMouseEvent(null, type, p, 0);
      if (type !== 5) $.CGEventSetIntegerValueField(event, 1, 1);
      $.CGEventPost(0, event);
      delay(0.06);
    }
    delay(0.35);
  }
  function key(code, flags, sheet) {
    requireState(app.active && isFocused(sheet || candidates[0]), 'focus');
    for (const down of [true, false]) {
      const event = $.CGEventCreateKeyboardEvent(null, code, down);
      $.CGEventSetFlags(event, flags);
      // NSOpenPanel is hosted by a separate service and ignores keys sent to the app PID.
      if (sheet) $.CGEventPost(0, event);
      else $.CGEventPostToPid(pid, event);
      delay(0.06);
    }
  }
  function fill(field, text) {
    mouse(field);
    guard();
    const pb = $.NSPasteboard.generalPasteboard;
    const saved = $.NSMutableArray.alloc.init, items = pb.pasteboardItems;
    for (let i = 0; items && i < items.count; i++) {
      const old = items.objectAtIndex(i), copy = $.NSPasteboardItem.alloc.init;
      for (let j = 0; j < old.types.count; j++) {
        const type = old.types.objectAtIndex(j), data = old.dataForType(type);
        if (data) copy.setDataForType(data, type);
      }
      saved.addObject(copy);
    }
    pb.clearContents;
    const written = pb.setStringForType($(text), $.NSPasteboardTypeString), revision = pb.changeCount;
    try {
      requireState(written);
      guard();
      key(9, 1 << 20);
      delay(0.4);
    } finally {
      if (pb.changeCount === revision) {
        pb.clearContents;
        if (saved.count) pb.writeObjects(saved);
      }
    }
  }
  function pick(path) {
    function waitFor(fn) {
      for (let i = 0; i < 60; i++) {
        requireState(app.active, 'focus');
        const result = fn();
        if (result) return result;
        delay(0.12);
      }
      throw new Error('picker');
    }
    const byId = id => descendants(focused(), el => ObjC.unwrap(ax(el, 'AXIdentifier')) === id);
    const open = () => descendants(focused(), el => ObjC.unwrap(ax(el, 'AXRole')) === 'AXButton' &&
      ['Open', '打开'].includes(ObjC.unwrap(ax(el, 'AXTitle'))));
    const sheet = waitFor(() => {
      const win = focused();
      return ObjC.unwrap(ax(win, 'AXIdentifier')) === 'open-panel' && open() && win;
    });
    delay(0.55);
    key(5, (1 << 20) | (1 << 17), sheet);
    const field = waitFor(() => byId('PathTextField'));
    const go = focused();
    requireState(ObjC.unwrap(ax(go, 'AXIdentifier')) === 'GoToWindow', 'picker');
    requireState($.AXUIElementSetAttributeValue(field, $('AXValue'), $(path)) === 0, 'picker');
    waitFor(() => byId(path) && ObjC.unwrap(ax(field, 'AXValue')) === path);
    key(36, 0, go);
    const button = waitFor(() => isFocused(sheet) && !byId('PathTextField') && open());
    requireState(isFocused(sheet) && $.AXUIElementPerformAction(button, $('AXPress')) === 0, 'picker');
    waitFor(() => isFocused(candidates[0]));
    delay(0.5);
  }
  function scroll(anchor, amount) {
    mouse(anchor, 0, 0, true);
    guard();
    $.CGEventPost(0, $.CGEventCreateScrollWheelEvent(null, 0, 1, -Math.round(amount)));
    delay(0.8);
  }
  if (mainWindow) {
    const attr = (el, name) => ObjC.unwrap(ax(el, name));
    const inChat = name => descendants(candidates[0], el =>
      attr(el, 'AXIdentifier') === 'current_chat_name_label' && attr(el, 'AXValue') === name);
    const hasPostingLink = () => descendants(candidates[0], el =>
      attr(el, 'AXIdentifier') === 'chat_bubble_item_view' && attr(el, 'AXTitle') === postingURL &&
      attr(ax(el, 'AXParent'), 'AXIdentifier') === 'chat_message_list');
    return {read, click: mouse, inChat, hasPostingLink};
  }
  return {read, click: mouse, wait: delay, fill, pick, scroll, submit: mouse};
}

function run() {
  ObjC.import('AppKit');
  ObjC.import('ApplicationServices');
  ObjC.import('Vision');
  const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  const request = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding)));
  try {
    let ui;
    if (request.fileTransferName) {
      openPostingLink(windowUI(request, true), request.fileTransferName);
      for (let i = 0; i < 20 && !ui; i++) {
        delay(0.4);
        try { ui = windowUI(request); } catch (error) {
          if (error.message !== 'missing') throw error;
        }
      }
      requireState(ui, 'composer');
      waitForComposer(ui);
    } else {
      ui = windowUI(request);
    }
    return JSON.stringify(compose(ui, request));
  } catch (error) {
    return JSON.stringify({error: error.message});
  }
}
