// 验证码识别规则
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruleCode } from '../src/code.js';

const cases = [
  ['您的验证码', '【某某】您的验证码为：384920，5分钟内有效。', '384920'],
  ['Your verification code', 'Your verification code is 482 913. It expires in 10 minutes.', '482913'],
  ['123456 is your Instagram code', 'Hi, someone tried to log in.', '123456'],
  ['Sign in to Slack', 'Enter this code to sign in: 739201\n\n© 2026 Slack', '739201'],
  ['GitHub', 'Verification code\n\nA7K29Q\n\nIf you did not request', 'A7K29Q'],
  ['登录验证', '验证码 5821 用于登录，请勿泄露。客服 400-123-4567', '5821'],
  ['Your one-time passcode', 'Your one-time passcode: 90817264', '90817264'],
  ['Your PIN', 'Your PIN is 4821', '4821'],
];
const none = [
  ['Spring sale', 'Use code SPRING20 for 20% off! Valid until 2026.'],
  ['Your order 12345678', 'Thanks for your order #12345678 totalling $1234.'],
  ['Welcome', 'Thanks for signing up. Click the link to confirm.'],
  ['会议通知', '会议时间 2026-12-01 14:00，会议号 8812 3344'],
];

for (const [subject, text, want] of cases) {
  test(`识别:${subject}`, () => assert.equal(ruleCode(subject, text), want));
}
for (const [subject, text] of none) {
  test(`不误认:${subject}`, () => assert.equal(ruleCode(subject, text), ''));
}
