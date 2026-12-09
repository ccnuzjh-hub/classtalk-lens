# ClassTalk Lens 数据模型

## 数据流

```text
Project
  └─ SourceTurn
       └─ UtteranceUnit
            ├─ DiscourseRelation
            └─ CodeAssignment

CodingScheme
  └─ SchemeDimension
       ├─ LabelDefinition
       ├─ SchemeExample
       └─ CodeAssignment

Project
  ├─ RunRecord
  ├─ ProjectStructureSettings
  └─ AuditEvent

StructureRuleVersion
  ├─ ProjectStructureSettings
  ├─ RunRecord
  ├─ StructureCorrectionCase
  ├─ StructureRuleEvaluation
  └─ StructureRuleReleaseEvent
```

## 核心对象

### Project

管理一份课堂分析项目，保存项目名称、来源格式、原始文本、状态和时间信息。

### SourceTurn

保存原始转写中的一次连续发言。它是来源定位单位，不因标注切分而变化。

### UtteranceUnit

保存实际标注单位。一个来源话轮可以对应一个或多个话语单元。`utteranceId` 是项目内稳定编号；未切分时使用 `U044`，切分后使用 `U044A`、`U044B`。`sourceSegmentNumber` 保存活动单元在来源话轮中的顺序；`active` 区分当前结构和可追溯历史。

### DiscourseRelation

保存话语单元之间的功能关系。MVP 支持 `responds_to` 和 `feedback_on`。关系可以为空、非相邻，并且必须指向同一项目中真实存在的话语单元；被移除或因切分失效的关系会软失活，不物理删除。

### CodingScheme

保存一份可版本化的编码框架。内置框架和用户自定义框架使用同一种结构；发布后的版本不原地修改。

### SchemeDimension

保存编码维度、研究含义、编码单位、说话人和结构角色条件、必要关系、单选或多选规则及缺失值语义。P0 只发布 `utterance` 维度。

### LabelDefinition

保存稳定标签代码、显示名称、操作性定义、纳入与排除标准及边界规则。数据库不再为具体研究主题写死标签枚举。

### SchemeExample

保存示例、反例和对比案例，并记录上下文、适用性、标签、理由、来源和人工确认状态。

### CodeAssignment

保存任意框架维度对编码对象的结果。P0 的编码对象为话语单元，P1 可扩展到关系和互动片段。结果引用框架 ID、不可变版本、维度 ID 和动态标签定义。

当前内置维度包括：

- `teacher_question_bloom`：教师问题的 Bloom 六类主标签；
- `student_response_solo`：学生回答的 SOLO 五类主标签；
- `teacher_feedback_type`：教师反馈的三类主标签。

子分类、关键词和示例只用于判定，不允许写入标签关联表。通用模型可在适用性字段保存 `applicable`、`not_applicable`、`uncertain`，但三套内置框架的缺失值策略设置为 `allowUncertain: false`，每个适用单元必须关联一个主分类标签。AI 建议、依据和人工最终编码分别保存。

### ProjectCodingScheme

保存每个项目明确选择的已发布自定义框架及其不可变版本。三套内置框架默认启用，不写入选择表；取消选择只会从当前 P06/P07 工作视图移除该框架，不物理删除既有编码与审计记录。

### ModelAdapterProfile / ModelTaskSetting

`ModelConnection` 保存用户命名的模型连接、协议类型、基础地址和密钥环境变量名称；一个连接可派生一个或多个任务适配器。`ModelAdapterProfile` 保存任务类型、适配器种类、供应商、模型/引擎名称、提示版本、非敏感配置、可用状态及其连接引用。`ModelTaskSetting` 分别固定结构与编码任务的活动配置。密钥值不进入数据库；缺少密钥的云端配置不能成为活动适配器。当前外部连接先派生 P06 编码适配器，P03 仍使用本地结构规则。

P06 本地预编码每次创建 `coding` 类型的 `RunRecord`，并按话语单元、维度和框架版本更新 AI 阶段。人工阶段通过 `code_assignment_labels.stage = 'final'` 单独保存；重新运行不得删除或替换 final 标签。SOLO 与教师反馈的关系上下文在展示时从当前活动关系确定性读取。

### RunRecord

记录一次结构识别或预编码运行所使用的模型/规则引擎、配置、输入版本、原始输出、状态和错误，支持问题排查与复现。结构运行额外记录 `structureRuleVersionId` 和 `appliedAt`；没有 `appliedAt` 的运行只是只读预览。当前自动结构建议使用 `local_rules_v1`，并把每个单元的建议理由与运行统计保存在原始输出中。

### StructureRuleVersion

保存切分、结构角色和关系建议所使用的规则/模型版本，包括状态、引擎类型、引擎键、配置、基础版本、版本说明和发布时间。候选配置可包含精确来源话轮覆盖、严格相似模式及其固定阈值策略；候选版可用于评估，已归档版本不能用于新的项目运行。

### ProjectStructureSettings

固定项目当前选择的结构规则版本。选择规则不等于应用建议；每次生成的 `RunRecord` 仍保存实际版本，保证项目结果可复现。

### StructureCorrectionCase

保存一次已应用结构建议与 P03 人工最终结果之间的差异，包含来源话轮、运行版本、上下文、建议快照、人工快照、修正类型、审批状态和数据用途。`calibration` 用于候选生成，`evaluation` 仅用于独立测试；保存 P03 只负责采集，案例默认不批准。

### StructureRuleEvaluation

保存候选规则与其基础规则在已批准评估集上的指标与逐例明细。首版指标包括切分、结构角色、关系和整例正确率；没有评估案例时状态为 `insufficient_data`。

### StructureRuleReleaseEvent

保存候选规则的人工发布或回滚操作，包括目标版本、采用的评估记录、人工说明、受影响项目数量和操作时间。回滚不删除规则、运行或评估历史，只把目标版本标记为已归档。

### AuditEvent

记录人工修改前后的结构化状态。修改一条关系时，只影响该关系及依赖它的编码，不应覆盖其他人工确认结果。

## 关键约束

1. 同一来源话轮的切分单元必须具有相同 `speaker`。
2. `sourceSegmentNumber` 必须从 1 连续递增。
3. 切分文本按顺序拼接后必须与来源话轮文本完全相同。
4. `response` 只能通过 `responds_to` 指向 `question`。
5. `feedback` 只能通过 `feedback_on` 指向 `response`。
6. 编码结果必须引用真实存在且版本一致的框架、维度和标签。
7. 只有适用性为 `applicable` 时才能保存标签；其他状态不得附带标签。
8. 单选或多选约束由维度定义决定，不由页面硬编码。
9. Bloom 只适用于教师 `question`，SOLO 只适用于带 `responds_to` 关系的学生 `response`，教师反馈分类只适用于带 `feedback_on` 关系的教师 `feedback`。
10. 人工确认结果不得被后续模型运行静默覆盖。
11. 删除或修改关系后，依赖该关系的编码必须进入待复核状态。
12. 最终编码只能保存框架正式标签；子分类不能作为输出标签。
13. SOLO 必须结合其指向的教师提问判断，不能仅凭回答长度或连接词机械分类。
14. 候选规则只能读取已批准校准案例生成，评估指标只能读取已批准评估案例计算。
15. 人工快照发生变化时，既有案例自动撤销批准，必须重新审核。
16. 候选版发布前必须存在至少包含一个独立案例的完成评估，并记录发布说明。
17. 回滚有已发布后继版本的规则前，必须先回滚后继版本；仍选择被回滚版本的项目统一切回其基础版本。
