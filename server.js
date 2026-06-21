const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'submissions.json');

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]', 'utf8');
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'yanzike-full-task1-task2-task3-task4' });
});

app.get('/api/submissions', (_req, res) => {
  ensureDataFile();
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8') || '[]');
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: '读取提交数据失败', detail: err.message });
  }
});

app.post('/api/submissions', (req, res) => {
  ensureDataFile();
  try {
    const list = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8') || '[]');
    const record = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      createdAt: new Date().toISOString(),
      ...req.body
    };
    list.push(record);
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
    res.json({ ok: true, record });
  } catch (err) {
    res.status(500).json({ error: '保存提交数据失败', detail: err.message });
  }
});




app.post('/api/task2-optional-ai-score', async (req, res) => {
  try {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ ok: false, fallback: true, error: 'DeepSeek API Key 未配置，已启用本地规则兜底评分。' });
    }

    const {
      product = '',
      otherProduct = '',
      checked = [],
      custom = '',
      text = '',
      localScore = 0
    } = req.body || {};

    const prompt = `你是一名初中地理作业评价助手。请评价“任务二选做题：迁移提升”。

题目：学生选择一种家乡农产品或农业场景，并为它设计“生态+科技”农业发展方案。页面提供的可选措施包括：套种绿肥作物、减少化肥农药、保护生物多样性、使用智慧监测设备、发展生态品牌、发展研学或乡村旅游；学生也可以在“其他补充措施”中手动填写自己的做法。

满分5分，评分标准：
1. 能选择一种具体家乡农产品或农业场景，0-1分；
2. 方案中能体现生态措施，如套种绿肥、减少化肥农药、保护生物多样性、生态品牌、研学或乡村旅游等，0-1分；
3. 方案中能体现科技措施或智慧管理，如智慧监测、智慧灌溉、病虫害预警、手机查看数据、数字平台、节水设施等，0-1分；
4. 农业方案描述较详细，能说清楚具体做法、实施过程或应用场景，0-1分；
5. 表述合理，能说明方案带来的生态、经济、品质提升或农民增收等效果，0-1分。

请按0-5分评分，允许整数分。评价要鼓励学生，并指出可以补充的方向。不要因为文字不长而过度扣分，只要勾选、补充内容和方案表达能体现相应要点，也可以给分。

学生作答：
农产品或农业场景：${product || otherProduct}
勾选措施：${Array.isArray(checked) ? checked.join('、') : String(checked || '')}
其他补充措施：${custom}
方案表达：${text}
本地规则初评分：${localScore}/5，可作为参考。

必须只返回JSON，不要输出其他文字。JSON格式：
{
  "score": 0,
  "level": "优秀/良好/合格/待提升",
  "comment": "给学生的一句话评价",
  "suggestion": "具体改进建议",
  "strengths": ["优点1", "优点2"],
  "weaknesses": ["不足1", "不足2"]
}`;

    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        messages: [
          { role: 'system', content: '你是严谨、鼓励性的初中地理作业评分助手，只输出JSON。' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
        stream: false
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(502).json({ ok: false, fallback: true, error: 'DeepSeek 调用失败，已启用本地规则兜底评分。', detail: data });
    }

    let content = data?.choices?.[0]?.message?.content || '{}';
    let result;
    try {
      result = JSON.parse(content);
    } catch (_err) {
      const match = String(content).match(/\{[\s\S]*\}/);
      result = match ? JSON.parse(match[0]) : {};
    }

    let score = Math.round(Number(result.score || 0));
    score = Math.max(0, Math.min(5, score));

    res.json({
      ok: true,
      source: 'DeepSeek AI',
      score,
      level: result.level || (score >= 5 ? '优秀' : score >= 4 ? '良好' : score >= 3 ? '合格' : '待提升'),
      comment: result.comment || 'AI已完成评价。',
      suggestion: result.suggestion || '可以继续补充生态措施和科技应用的具体做法。',
      strengths: Array.isArray(result.strengths) ? result.strengths : [],
      weaknesses: Array.isArray(result.weaknesses) ? result.weaknesses : []
    });
  } catch (err) {
    res.status(500).json({ ok: false, fallback: true, error: 'AI评分异常，已启用本地规则兜底评分。', detail: err.message });
  }
});

app.post('/api/task4-ai-score', async (req, res) => {
  try {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ ok: false, fallback: true, error: 'DeepSeek API Key 未配置，已启用本地规则兜底评分。' });
    }

    const {
      planChoice = '',
      planBenefit = '',
      planNotice = '',
      planText = '',
      localScore = 0
    } = req.body || {};

    const prompt = `你是一名初中地理作业评价助手。请评价“任务四第2小题：小小茶园规划师”。

题目：学生从A生态套种、B智慧茶园管理系统、C茶旅融合精品线路中选择一种方案，并补充“这样做有利于……”和“但还要注意……”，形成完整表达。

满分13分，评分建议：
1. 选择方案明确、与题目相关：0-2分；
2. 能说明有利作用，如生态保护、科技赋能、品质提升、文化传承、市场增收、茶旅融合等：0-4分；
3. 能指出注意事项，如防止过度开发、控制成本、保护生态、数据维护、尊重农民意愿、保证安全等：0-4分；
4. 表达完整，能形成“我选择……这样做有利于……但还要注意……”的完整句：0-3分。

请严格按0-13分评分，允许整数分。不要因为表述不完全一致而扣过多分，重在判断地理思维、生态意识、科技应用和可持续发展意识。

学生作答：
选择方案：${planChoice}
这样做有利于：${planBenefit}
但还要注意：${planNotice}
完整表达：${planText}

本地规则初评分：${localScore}/13，可作为参考，但你可以根据表达质量调整。

必须只返回JSON，不要输出其他文字。JSON格式：
{
  "score": 0,
  "level": "优秀/良好/合格/待提升",
  "comment": "给学生的一句话评价",
  "suggestion": "具体改进建议",
  "strengths": ["优点1", "优点2"],
  "weaknesses": ["不足1", "不足2"]
}`;

    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        messages: [
          { role: 'system', content: '你是严谨、鼓励性的初中地理作业评分助手，只输出JSON。' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
        stream: false
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(502).json({ ok: false, fallback: true, error: 'DeepSeek 调用失败，已启用本地规则兜底评分。', detail: data });
    }

    let content = data?.choices?.[0]?.message?.content || '{}';
    let result;
    try {
      result = JSON.parse(content);
    } catch (_err) {
      const match = String(content).match(/\{[\s\S]*\}/);
      result = match ? JSON.parse(match[0]) : {};
    }

    let score = Math.round(Number(result.score || 0));
    score = Math.max(0, Math.min(13, score));

    res.json({
      ok: true,
      source: 'DeepSeek AI',
      score,
      level: result.level || (score >= 12 ? '优秀' : score >= 10 ? '良好' : score >= 7 ? '合格' : '待提升'),
      comment: result.comment || 'AI已完成评价。',
      suggestion: result.suggestion || '可以继续补充生态保护、科技应用和可持续发展方面的具体措施。',
      strengths: Array.isArray(result.strengths) ? result.strengths : [],
      weaknesses: Array.isArray(result.weaknesses) ? result.weaknesses : []
    });
  } catch (err) {
    res.status(500).json({ ok: false, fallback: true, error: 'AI评分异常，已启用本地规则兜底评分。', detail: err.message });
  }
});

app.delete('/api/submissions', (_req, res) => {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, '[]', 'utf8');
  res.json({ ok: true });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`燕子窠四任务作业已启动：http://localhost:${PORT}`);
});
