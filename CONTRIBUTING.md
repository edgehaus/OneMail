# 参与贡献 / Contributing

欢迎提 Issue 和 Pull Request。/ Issues and pull requests are welcome.

## 报告问题 / Reporting bugs

请用 [问题模板](https://github.com/edgehaus/onemail/issues/new/choose)，写清楚版本、部署方式和复现步骤。
涉及安全的问题请不要公开提 Issue，先私下联系维护者。

Use the [issue templates](https://github.com/edgehaus/onemail/issues/new/choose) and include the version, how you deployed, and steps to reproduce.
Please report security issues privately instead of opening a public issue.

## 本地开发 / Local development

```bash
npm install
npx wrangler dev --port 8788   # 本机运行 / run locally
npm test                       # 自动化测试，需要 Node 22.5+ / tests, Node 22.5+
```

## 提交代码 / Pull requests

- 一个 PR 只做一件事 / One change per pull request
- 提交前跑 `npm test`，新功能请补测试 / Run `npm test`; add tests for new behavior
- 界面文案写中文，并在 `public/js/i18n.js` 补英文；测试会检查漏翻 / UI text is written in Chinese with an English entry in `public/js/i18n.js`; a test catches missing translations
- 改了界面可以用 `npm run screenshots` 重新生成 README 截图 / Regenerate README screenshots with `npm run screenshots` after UI changes

## 许可证 / License

提交的代码按 [MIT](LICENSE) 许可发布。/ Contributions are released under the [MIT](LICENSE) license.
