# DeltaSync

[English](./readme.md)

DeltaSync 封装 [Yjs](https://docs.yjs.dev/)，负责文档的本地持久化和按需双向同步。打开文档即可拿到原生 `Y.Doc`。数据结构、并发合并和删除语义都由 Yjs 管理。安装包时会自动安装运行时依赖 `yjs`，也可从 `delta-sync` 导入 `Y` 使用同一份运行时。

## 两台设备离线编辑

以下示例使用 ESM。两台设备有各自的本地存储，第三个内存适配器模拟共享端。

```js
import { InMemoryAdapter, openDocument } from 'delta-sync'

const shared = new InMemoryAdapter()
const a = await openDocument('draft', new InMemoryAdapter())
const b = await openDocument('draft', new InMemoryAdapter())

const left = a.doc.getText('body')
const right = b.doc.getText('body')
left.insert(0, 'Hello')
await a.sync(shared)
await b.sync(shared)

left.insert(0, '👋 ')
right.insert(right.length, '!')
await a.sync(shared)
await b.sync(shared)
await a.sync(shared)
console.log(left.toString(), right.toString()) // 👋 Hello! 👋 Hello!

await a.close()
await b.close()
```

两端先共享一次初始内容，之后各自离线编辑。最后一次 `a.sync(shared)` 让 A 取得 B 上传的感叹号。不要在每台设备上各自插入相同初始正文，Yjs 会将它们视为独立插入。

文本用 `doc.getText(name)`，键值用 `doc.getMap(name)`，有序列表用 `doc.getArray(name)`。对同一个 Map 键并发写入普通 JSON 对象时，Yjs 会选定一个值。需要逐字段合并时使用嵌套的 Yjs 共享类型。可用 `doc.transact()` 合并多次编辑。

## 生命周期

| 调用 | 行为 |
| --- | --- |
| `await openDocument(id, storage)` | 从本地恢复指定 ID 的文档。首次打开为空文档，`doc.guid` 等于 ID。 |
| `await handle.save()` | 仅保存到本地。写入期间的新编辑会留待下次保存。 |
| `await handle.sync(peer)` | 先保存本地编辑，再与共享端交换增量，最后保存合并结果。同一文档句柄的同步轮次串行执行。 |
| `await handle.close()` | 等待已发起的同步结束，保存剩余编辑并销毁文档。存储实例可继续复用。 |

编辑不会自动触发保存或联网。由应用选择保存时机及重连后的同步时机。传输期间产生的新编辑可能需要下一轮同步。本地保存与网络请求独立排队。失败时 Promise 会拒绝，可重试相应操作。关闭时保存失败会保留文档，请先处理错误再重试。请用句柄的 `close()` 管理生命周期，直接调用 `doc.destroy()` 会绕过保存。

## 存储

每个文档 ID 对应一份 Yjs 二进制快照。写入时在最新快照上合并增量，避免过期副本覆盖并发编辑。存储实例可作本地库，也可实现共享端。内存适配器仅在实例存活期间保存数据。

### 浏览器 IndexedDB

```js
import { IndexedDBAdapter, openDocument } from 'delta-sync'

const storage = new IndexedDBAdapter({ dbName: 'my-yjs-drafts' })
const draft = await openDocument('draft', storage)
draft.doc.getMap('meta').set('title', 'Offline')
await draft.close()

const reopened = await openDocument('draft', storage)
console.log(reopened.doc.getMap('meta').get('title')) // Offline
await reopened.close()
await storage.close()
```

默认库名为 `deltaSyncYjs`，对象仓库为 `yjsDocuments`。同一读写事务内完成读取、合并与写回。多个标签页之间没有自动广播。

### Node.js 文件

```js
import { openDocument } from 'delta-sync'
import { FileAdapter } from 'delta-sync/adapters/file'

const storage = new FileAdapter('./data')
const draft = await openDocument('draft', storage)
draft.doc.getMap('meta').set('title', 'First draft')
await draft.save()
await draft.close()
```

文件保存在根目录下的 `yjs/` 中，以文档 ID 的摘要命名。使用临时文件和重命名替换快照。同一 Node.js 进程内对同一路径的写入串行执行。多进程或多工作线程共享目录时，请统一由一个写入者处理。

## 接入自己的服务端

客户端实现 `SyncPeer`，把两次调用转发到服务端对应的存储方法。所有向量和更新使用原生 `Uint8Array`。

1. `getStateVector(id)` 返回共享端当前的 Yjs 状态向量。
2. `exchange(id, vector, update)` 在最新快照上合并客户端更新，提交成功后返回客户端向量尚缺少的更新。双方使用 Yjs V1 更新编码。仅删除内容时向量可能不变，仍需交换更新。

自定义存储继承 `DocumentStore`，实现 `load(id)` 和 `transact(id, apply)`。在原子事务中将最新快照或 `undefined` 传给 `apply`，若结果含 `snapshot` 则写回，提交后返回 `reply`。传输协议、访问控制、账号隔离和在线通知由宿主负责。本库没有内置网络服务或后台轮询。

<!--
## 从 0.1.x 迁移

0.2 是破坏性重写。旧版 `SyncEngine`、按记录同步的协议和可选绑定已移除。新库不会自动读取、转换或清理旧记录。先备份并用旧版本导出业务数据，用一个写入者将其一次性写入新的 Yjs 文档，再让其他设备同步。若已有 Yjs 二进制更新，可用 `Y.applyUpdate(handle.doc, bytes)` 恢复并保存。请给新格式使用独立库名或路径，客户端与服务端需使用同一协议。
-->

## 本地构建

```sh
npm ci
npm run typecheck
npm test -- --run
npm run build
npm pack
```

[MIT 许可证](./LICENSE)
