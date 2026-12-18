const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const root = join(__dirname, '../src/wechat_cli');
const source = readFileSync(join(root, 'backends/macos/assets/native-agent.js'), 'utf8');

function agent(profile, readers = []) {
  const context = {
    WECHAT_NATIVE_PROFILE: profile,
    Process: {attachModuleObserver() {}, pointerSize: 8},
    Module: {load: () => ({enumerateExports: () => readers.map(name => ({name, address: name}))})},
    NativeFunction: function(address) { return () => address; },
    rpc: {},
  };
  vm.runInNewContext(source, context);
  return context;
}

test('a newer record layout cannot fall back to a legacy reader', () => {
  const legacy = ['bridge_read_chats_v2', 'bridge_read_messages'];
  const current = ['bridge_read_chats_421', 'bridge_read_messages_421'];
  const common = [...source.matchAll(/ownExport\('(\w+)'\)/g)].map(match => match[1]);
  const profile = require(join(root, 'compatibility/macos-arm64/4.2.1-270692.json'));
  const old = require(join(root, 'compatibility/macos-arm64/4.2.0-270390.json'));
  for (const [release, expected] of [[old, legacy], [profile, current]]) {
    const support = agent(release, [...common, ...legacy, ...current]).supportFunctions();
    assert.deepEqual([support.chats(), support.messages()], expected);
  }
  assert.throws(() => agent(profile, [...common, ...legacy]).supportFunctions(), /native_support_export_missing/);
  assert.throws(() => agent({recordLayout: 'unknown'}).supportFunctions(), /native_layout_unsupported/);
});

test('preparing text works without send targets, but sending does not', () => {
  const profile = require(join(root, 'compatibility/macos-arm64/4.2.1-270692.json'));
  const context = agent(profile);
  Object.assign(context, {
    Memory: {alloc: () => ({add: () => ({writePointer() {}})}), allocUtf8String: value => value},
    accountContext: () => ({}),
    nativeEntry: name => {
      if (!profile[name]) throw Error('missing ' + name);
      return profile[name];
    },
    inNativeTask: work => work(),
    supportFunctions: () => ({prepareText: () => ({readUtf8String: () => '{"prepared":true}'})}),
  });
  vm.runInNewContext("refreshConversations = () => { nativeState.chats = [{id:'filehelper'}]; };", context);
  assert.equal(context.rpc.exports.prepareText('filehelper', 'test').prepared, true);
  assert.throws(() => context.rpc.exports.sendText('filehelper', 'test'), /missing sendGroupMessages/);
});
