import { useRef, useState } from 'preact/hooks'
import {
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  DatabaseBackup,
  Info,
} from 'lucide-preact'
import { version } from '../../../package.json'
import { books } from '../data/catalog'
import { dateKey, wordId, type Preferences } from '../data/model'
import { dailyRemaining, estimatedCount, examPlan, sessionFor } from '../learning/session'
import { localMidnight } from '../learning/schedule'
import { android } from '../platform/storage'
import {
  busy,
  changeGoal,
  changed,
  configure,
  exitStudy,
  jumpTo,
  launch,
  notify,
  page,
  panel,
  progress,
  report,
  voice,
} from '../store'
import { BookInfo } from '../pages/Books'
import { Backup } from '../pages/Backup'
import { Drawer, scenes } from './layout'
import { Dialog } from './shared'
import { WordPanel } from './Definition'
import { EntryList } from './EntryList'

function ExamPlanner({ goal, onChoose }: { goal: number; onChoose: (goal: number) => void }) {
  const details = useRef<HTMLDetailsElement>(null)
  const [exam, setExam] = useState('')
  const [reserve, setReserve] = useState(14)
  const st = progress.value
  const book = books[st.selected]
  const remaining = book.total - (st.cursor[st.selected] || 0)
  const now = new Date()
  const today = dateKey(now)
  const plan = examPlan(remaining, st.days[today] || 0, today, exam, reserve)
  if (!st.chosen || !remaining) return null
  return (
    <details class="exam-plan" ref={details}>
      <summary>
        按考试日期估算 <ChevronDown size={16} />
      </summary>
      <small>
        {book.title}还剩 {remaining} 词。从今天算起，不含考试当天。
      </small>
      <label class="setting">
        考试日期
        <input
          type="date"
          value={exam}
          min={dateKey(localMidnight(now, 1))}
          onInput={(e) => setExam(e.currentTarget.value)}
        />
      </label>
      <label class="setting">
        预留复习时间
        <select value={reserve} onChange={(e) => setReserve(+e.currentTarget.value)}>
          {[0, 7, 14, 30].map((n) => (
            <option key={n} value={n}>
              {n ? n + ' 天' : '不预留'}
            </option>
          ))}
        </select>
      </label>
      <div role="status" class="exam-result">
        {!exam ? (
          '日期仅用于本次估算。'
        ) : !plan ? (
          '请选更晚的考试日期，或减少复习时间。'
        ) : plan.goal > 200 ? (
          '每天需学 ' + plan.goal + ' 词，超出每日 200 词上限。请减少预留时间或调整计划。'
        ) : (
          <>
            <span>
              可学 {plan.days} 天，每天建议 <b>{plan.goal} 词</b>
            </span>
            <button
              class="quiet"
              type="button"
              disabled={goal === plan.goal}
              onClick={() => {
                onChoose(plan.goal)
                if (details.current) {
                  details.current.open = false
                  details.current.querySelector('summary')?.focus()
                }
              }}
            >
              {goal === plan.goal ? '已填入' : '采用建议'}
            </button>
          </>
        )}
      </div>
    </details>
  )
}

function Goal({ onBack }: { onBack?: () => void }) {
  const [goal, setGoal] = useState(progress.peek().goal)
  const learned = progress.value.days[dateKey()] || 0
  const valid = Number.isInteger(goal) && goal >= 1 && goal <= 200
  return (
    <Dialog title="每日新词目标" onBack={onBack}>
      <form
        class="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          void changeGoal(goal).catch(report)
        }}
      >
        <div class="segments">
          {[10, 20, 30, 50].map((n) => (
            <button type="button" key={n} aria-pressed={goal === n} onClick={() => setGoal(n)}>
              {n} 词
            </button>
          ))}
        </div>
        <label class="setting">
          自定义目标
          <input
            type="number"
            min={1}
            max={200}
            step={1}
            inputMode="numeric"
            value={goal || ''}
            onInput={(e) => setGoal(e.currentTarget.valueAsNumber)}
          />
        </label>
        <ExamPlanner goal={goal} onChoose={setGoal} />
        <small role="status">
          {valid
            ? '今天已学 ' +
              learned +
              ' 词，' +
              (goal > learned ? '保存后还剩 ' + (goal - learned) + ' 词。' : '保存后今日目标已达成。')
            : '请输入 1 至 200 的整数。'}
        </small>
        <button class="primary" disabled={!valid}>
          保存目标
        </button>
      </form>
    </Dialog>
  )
}

function Duration() {
  const st = progress.value
  const [book, setBook] = useState(st.selected)
  const remaining = books[book].total - (st.cursor[book] || 0)
  const timed = sessionFor(st, 'timed')
  const seconds =
    timed && timed.targetMinutes ? Math.max(0, timed.targetMinutes * 60 - timed.elapsed) : 0
  return (
    <Dialog title="限时学习">
      <div class="stack duration-options">
        <label class="setting">
          学习词书
          <select value={book} onChange={(e) => setBook(+e.currentTarget.value)}>
            {books.map((b, i) => (
              <option key={i} value={i}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <p>按近期速度估算词数，到点可继续或休息。</p>
        {timed && (
          <button class="duration" disabled={busy.value} onClick={() => launch({ resume: 'timed' })}>
            <b>继续限时学习</b>
            <span class="duration-details">
              <span>{books[timed.book].title}</span>
              {seconds > 0 && (
                <time dateTime={'PT' + seconds + 'S'}>
                  剩余 {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                </time>
              )}
            </span>
            <ChevronRight size={17} />
          </button>
        )}
        {[2, 5, 10].map((n) => (
          <button
            key={n}
            class="duration"
            disabled={busy.value || !remaining}
            onClick={() => launch({ mode: 'learn', minutes: n, book })}
          >
            <b>{n} 分钟</b>
            <span>约 {Math.min(remaining, estimatedCount(st, n))} 词</span>
            <ChevronRight size={17} />
          </button>
        ))}
        {remaining ? (
          <button class="quiet" onClick={() => launch({ mode: 'learn', book })}>
            {dailyRemaining(st, new Date(), book) ? '按每日计划学习' : '今日已达标，继续加练'}
          </button>
        ) : (
          <small>这本词书已经学完，请选择另一本。</small>
        )}
      </div>
    </Dialog>
  )
}

function History() {
  const s = progress.value.session!
  const hideCurrent =
    progress.value.settings.listening && !s.readInstead && (!s.revealed || s.position < s.completed)
  const viewed = s.items.slice(0, s.completed + 1)
  const history = Math.max(
    0,
    viewed.findIndex((e) => e.kind !== 'past'),
  )
  return (
    <Dialog title="本组学习记录">
      <div class="trail">
        {viewed.map(({ key, word, kind }, i) => (
          <button key={i} onClick={() => jumpTo(i)} aria-current={i === s.position ? 'step' : undefined}>
            <span class="ordinal">{kind === 'past' ? '此前' : '第 ' + (i - history + 1) + ' 词'}</span>
            {hideCurrent && i === s.completed ? <b>听音题</b> : <b lang="en">{word.name}</b>}
            {progress.value.fuzzy[wordId(key, word.name)] && (
              <BookmarkCheck size={16} aria-label="模糊单词" />
            )}
            <small>
              {i === s.position
                ? '当前'
                : i === s.completed
                  ? '待学'
                  : kind === 'past'
                    ? '回看'
                    : kind === 'learn'
                      ? '新学'
                      : '复习'}
            </small>
          </button>
        ))}
      </div>
      {s.position < s.completed && s.completed < s.items.length && (
        <button class="primary wide" onClick={() => jumpTo(s.completed)}>
          返回当前单词
        </button>
      )}
    </Dialog>
  )
}

let returnToSettings = false
function openFromSettings(target: 'backup' | 'about' | 'help' | 'legacy' | 'goal') {
  returnToSettings = true
  panel.value = target
}

export function SettingsContent({ inStudy }: { inStudy: boolean }) {
  const st = progress.value
  const prefs = st.settings
  return (
    <div class="settings">
      <fieldset>
        <legend>学习方式</legend>
        <div class="segments">
          <button aria-pressed={!prefs.precise} onClick={() => configure({ precise: false })}>
            轻松模式
          </button>
          <button aria-pressed={prefs.precise} onClick={() => configure({ precise: true })}>
            精确模式
          </button>
        </div>
        <small>
          {prefs.precise
            ? '查看释义后点词卡或按空格默认按「记得」顺流前进，也可点击或按 1-4 精细评分，由 FSRS 安排下次复习。'
            : '点击查看释义，再点切换单词。'}
        </small>
        <button class="setting" onClick={() => openFromSettings('goal')}>
          每日新词目标{' '}
          <span>
            {st.goal} 词 <ChevronRight size={16} />
          </span>
        </button>
        <label class="setting">
          听音模式（先听后看）
          <input
            type="checkbox"
            role="switch"
            checked={prefs.listening}
            onChange={() => configure({ listening: !prefs.listening })}
          />
        </label>
        <small>
          {inStudy && prefs.listening && st.session?.readInstead
            ? '本组已改为看词，下组恢复听音。'
            : prefs.listening
              ? '背词时先朗读并隐藏拼写，点击词卡同时揭晓单词与释义。'
              : '直接显示英文单词，适合常规看词回忆。'}
        </small>
        <label class="setting">
          双击加入模糊单词
          <input
            type="checkbox"
            role="switch"
            checked={prefs.doubleTap}
            onChange={() => configure({ doubleTap: !prefs.doubleTap })}
          />
        </label>
        <small>
          {prefs.doubleTap
            ? '单击会稍等以识别双击。点底部按钮可立即翻卡。'
            : '单击立即翻卡，点书签可标记模糊词。'}
        </small>
        <label class="setting">
          始终显示音标
          <input
            type="checkbox"
            role="switch"
            checked={prefs.phonetic}
            onChange={() => configure({ phonetic: !prefs.phonetic })}
          />
        </label>
        <label class="setting">
          自动朗读单词
          <input
            type="checkbox"
            role="switch"
            checked={prefs.autoSpeak}
            onChange={() => configure({ autoSpeak: !prefs.autoSpeak })}
          />
        </label>
        <div class="setting">
          朗读语速
          <div class="segments">
            <button
              aria-pressed={!prefs.slowSpeech}
              onClick={() => {
                configure({ slowSpeech: false })
                voice('Wordleaf')
              }}
            >
              正常
            </button>
            <button
              aria-pressed={prefs.slowSpeech}
              onClick={() => {
                configure({ slowSpeech: true })
                voice('Wordleaf')
              }}
            >
              慢速
            </button>
          </div>
        </div>
        <div class="setting">
          发音偏好
          <div class="segments">
            {(['US', 'GB'] as const).map((accent) => (
              <button
                key={accent}
                aria-pressed={prefs.accent === accent}
                onClick={() => {
                  configure({ accent })
                  voice('Wordleaf', accent)
                }}
              >
                {accent === 'US' ? '美式' : '英式'}
              </button>
            ))}
          </div>
        </div>
        {!inStudy && <small>优先使用本机对应的离线英语语音。</small>}
      </fieldset>
      <details class="appearance" open={!inStudy}>
        <summary>
          外观与动效 <ChevronDown size={17} />
        </summary>
        <label class="setting">
          山水场景
          <select
            value={prefs.scene}
            onChange={(e) => configure({ scene: e.currentTarget.value as Preferences['scene'] })}
          >
            {Object.entries(scenes).map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <div class="setting">
          动效
          <div class="segments">
            {(['full', 'simple', 'off'] as const).map((key, i) => (
              <button
                key={key}
                aria-pressed={prefs.motion === key}
                onClick={() => configure({ motion: key })}
              >
                {['完整', '简洁', '关闭'][i]}
              </button>
            ))}
          </div>
        </div>
      </details>
      <div class="setting-links">
        {!inStudy && (
          <button onClick={() => openFromSettings('backup')}>
            <DatabaseBackup />
            学习记录备份
            <ChevronRight />
          </button>
        )}
        {!inStudy && Object.keys(st.saved).length > 0 && (
          <button onClick={() => openFromSettings('legacy')}>
            <BookmarkCheck />
            历史收藏
            <ChevronRight />
          </button>
        )}
        <button onClick={() => openFromSettings('help')}>
          <CircleHelp />
          背词操作
          <ChevronRight />
        </button>
        {!inStudy && (
          <button onClick={() => openFromSettings('about')}>
            <Info />
            关于词叶与联网说明
            <ChevronRight />
          </button>
        )}
        {!inStudy && android && (
          <label class="setting">
            打开时提醒新版本
            <input
              type="checkbox"
              role="switch"
              checked={prefs.checkUpdates}
              onChange={() => configure({ checkUpdates: !prefs.checkUpdates })}
            />
          </label>
        )}
      </div>
      {!inStudy && (
        <small>
          词叶 Wordleaf · {android ? 'Android' : 'Web'} v{android?.versionName() || version}
        </small>
      )}
    </div>
  )
}

function Settings() {
  returnToSettings = false
  const inStudy = page.value === 'study'
  return (
    <Dialog title={inStudy ? '背词设置' : '数据与设置'} wide={!inStudy}>
      <SettingsContent inStudy={inStudy} />
    </Dialog>
  )
}

function Legacy({ onBack }: { onBack?: () => void }) {
  const st = progress.value
  const items = Object.entries(st.saved).map(([key, word]) => ({ key, id: key, word }))
  return (
    <Dialog title="历史收藏" onBack={onBack}>
      <button
        class="subtle wide"
        onClick={() => {
          for (const { key, word } of items) {
            const id = wordId(key, word.name)
            st.fuzzy[id] ??= { key, word, added: Date.now() }
          }
          st.saved = {}
          changed(true)
          panel.value = null
          notify('已迁入模糊单词')
        }}
      >
        全部迁入模糊单词
      </button>
      <EntryList items={items} />
    </Dialog>
  )
}

function Help({ onBack }: { onBack?: () => void }) {
  return (
    <Dialog title="背词操作" onBack={onBack}>
      <dl class="help">
        <dt>查看和切换</dt>
        <dd>
          点词卡看释义，再点进入下一词（精确模式下默认按「记得」顺流前进，需要时再点底部评分）。向右滑回看，向左滑前进。点顶端进度可跳回已看过的单词。
        </dd>
        <dt>标记模糊词</dt>
        <dd>点书签加入，3 秒内可以撤销。可在背词设置中开启双击标记，模糊词专项复习时仅用书签标记。</dd>
        <dt>发音</dt>
        <dd>长按单词或英文例句，或点击扬声器朗读。听音失败时可重试，也可只在本组改看单词。</dd>
        <dt>延后复习</dt>
        <dd>
          揭晓后可将复习延后 90 天。手动延后不会增加连续记住的次数，在操作下一张词卡前可通过提示撤销。
        </dd>
        <dt>键盘操作</dt>
        <dd>
          空格或 → 前进，← 回看，M 标记，K 延后 90 天复习，S 或 V 朗读，数字 1 至 4 评分，Esc 退出。
        </dd>
      </dl>
    </Dialog>
  )
}

function About({ onBack }: { onBack?: () => void }) {
  return (
    <Dialog title="关于词叶" onBack={onBack}>
      <div class="stack">
        <h3>本地数据</h3>
        <p>词书与学习记录保存在当前设备。换机前可在「学习记录备份」导出进度。</p>
        <h3>联网说明</h3>
        <p>
          点击在线查词会将英文拼写发送给 Free Dictionary API，将英文释义发送给 MyMemory
          获取机译。最近的在线词条会缓存在本机。
        </p>
        {android && <p>启用新版本提醒后，应用打开时会向 GitHub 查询更新。确认下载后才会获取安装包。</p>}
        <h3>词库与许可</h3>
        <p>
          通用词表和考研红宝书来自 Qwerty Learner，例句来自 English Vocabulary。在线词条来自
          Wiktionary（CC BY-SA 3.0）。
        </p>
        <a
          href="https://github.com/RealKai42/qwerty-learner/tree/master/public/dicts"
          target="_blank"
          rel="noopener noreferrer"
        >
          Qwerty Learner
        </a>
        <a
          href="https://github.com/KyleBing/english-vocabulary"
          target="_blank"
          rel="noopener noreferrer"
        >
          English Vocabulary
        </a>
        <a href="https://github.com/hecongnan/wordleaf" target="_blank" rel="noopener noreferrer">
          词叶源码与词表
        </a>
      </div>
    </Dialog>
  )
}

export function Panels() {
  const open = panel.value
  if (!open) {
    returnToSettings = false
    return null
  }
  const backToSettings = returnToSettings
    ? () => {
        returnToSettings = false
        panel.value = 'settings'
      }
    : undefined
  if (open === 'menu') return <Drawer />
  if (open === 'settings') return <Settings />
  if (open === 'backup') return <Backup onBack={backToSettings} />
  if (open === 'history') return <History />
  if (open === 'goal') return <Goal onBack={backToSettings} />
  if (open === 'legacy') return <Legacy onBack={backToSettings} />
  if (open === 'duration') return <Duration />
  if (open === 'timeUp')
    return (
      <Dialog title="时间到了">
        <div class="stack">
          <p>本次限时学习已结束，进度已记录。</p>
          <button
            class="primary"
            onClick={() => {
              panel.value = null
            }}
          >
            继续本组
          </button>
          <button class="secondary" onClick={exitStudy}>
            休息一下
          </button>
        </div>
      </Dialog>
    )
  if (open === 'help') return <Help onBack={backToSettings} />
  if (open === 'about') return <About onBack={backToSettings} />
  if ('word' in open) return <WordPanel entry={open.word} update={open.update} />
  if ('book' in open) return <BookInfo id={open.book} shelf={open.shelf} />
  const restart = 'restart' in open
  return (
    <Dialog title={restart ? '从头学习这本书？' : '开始新的一组？'}>
      <div class="stack">
        <p>
          {restart
            ? '将重置「' + books[open.restart].name + '」的学习位置，保留词汇记录和复习计划。'
            : '这个模式还有未完成的单词。开始新一组后会替换原组，保留已学进度和其他模式的记录。'}
        </p>
        <button
          class="primary"
          disabled={busy.value}
          onClick={() =>
            launch(restart ? { mode: 'learn', book: open.restart, restart: true } : open.replace, true)
          }
        >
          <Check size={18} />
          确认开始
        </button>
        <button
          class="secondary"
          onClick={() => {
            panel.value = null
          }}
        >
          取消
        </button>
      </div>
    </Dialog>
  )
}
