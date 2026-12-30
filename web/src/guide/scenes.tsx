import type { CSSProperties, ReactNode } from 'react'
import { t } from '../language'

/**
 * Small moving pictures of the app for the guide. Each is drawn from two numbers only: the step it shows, and whether
 * that step has happened yet (`done`), so that the pointer can arrive first. CSS moves things between the two.
 */
export type Scene = (props: { step: number; done: boolean }) => ReactNode

type Box = [left: number, top: number, width?: number, height?: number]
/** In percent of the picture. */
const at = ([left, top, width, height]: Box, more?: Record<string, string | number>) =>
  ({ left: `${left}%`, top: `${top}%`, ...(width && { width: `${width}%` }), ...(height && { height: `${height}%` }), ...more }) as CSSProperties
const cls = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

const TABS = [t('Program', 'Timetable'), t('Veriler', 'Data'), t('Sınavlar', 'Exams'), t('Yönetim', 'Manage')]

function Screen({ tab, children }: { /** None on the home page. */ tab?: number; children: ReactNode }) {
  return (
    <div className="screen" aria-hidden="true">
      <div className="screen-bar">
        <b>Timetably</b>
        {tab !== undefined && TABS.map((name, i) => <span key={name} className={cls(i === tab && 'on')}>{name}</span>)}
      </div>
      <div className="screen-body">{children}</div>
    </div>
  )
}

function Pointer({ x, y, press }: { x: number; y: number; press?: boolean }) {
  return (
    <div className="pointer" style={at([x, y])}>
      {press && <i />}
      <svg viewBox="0 0 24 24"><path d="M5 2l14 11-6.5 1L9 21z" /></svg>
    </div>
  )
}

const Button = ({ box, primary, on, children }: { box: Box; primary?: boolean; on?: boolean; children: ReactNode }) =>
  <span className={cls('fake', primary && 'main', on && 'pressed')} style={at(box)}>{children}</span>

const Fade = ({ show, children }: { show: boolean; children: ReactNode }) => <div className={cls('layer', show && 'show')}>{children}</div>

const SUBJECTS = {
  math: [t('Matematik', 'Maths'), 215],
  physics: [t('Fizik', 'Physics'), 25],
  history: [t('Tarih', 'History'), 45],
  english: [t('İngilizce', 'English'), 330],
  music: [t('Müzik', 'Music'), 165],
  art: [t('Resim', 'Art'), 280],
} as const
type Subject = keyof typeof SUBJECTS
type Card = { subject: Subject; day: number; hour: number; bad?: boolean; pin?: boolean; dim?: boolean; hidden?: boolean; lifted?: boolean }

/** Five days with four hours each. */
function Week({ cards, box = [3, 18, 94, 79] }: { cards: Card[]; box?: Box }) {
  return (
    <div className="mini-week" style={at(box)}>
      {[t('Pzt', 'Mon'), t('Sal', 'Tue'), t('Çar', 'Wed'), t('Per', 'Thu'), t('Cum', 'Fri')].map((d, i) => <b key={d} style={at([i * 20, 0, 20])}>{d}</b>)}
      <div className="mini-cells">
        {cards.map((c, i) => (
          <span key={i} className={cls('tile', c.bad && 'bad', c.dim && 'dim', c.hidden && 'hidden', c.lifted && 'lifted')}
            style={at([c.day * 20, c.hour * 25, 20, 25], { '--hue': SUBJECTS[c.subject][1], '--n': i })}>
            <span>{SUBJECTS[c.subject][0]}{c.pin && <i>●</i>}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

const PLACED: [Subject, number, number][] = [
  ['math', 0, 0], ['physics', 0, 1], ['english', 0, 3], ['history', 1, 0], ['math', 1, 2], ['music', 2, 1],
  ['physics', 2, 2], ['english', 3, 0], ['art', 3, 1], ['math', 3, 3], ['history', 4, 1], ['art', 4, 2],
]
const cards = (change: (card: Card, i: number) => Partial<Card> = () => ({})) =>
  PLACED.map(([subject, day, hour], i): Card => { const card = { subject, day, hour }; return { ...card, ...change(card, i) } })

const Start: Scene = ({ step, done }) => {
  const moved = step > 2 || (step === 2 && done)
  return (
    <Screen tab={step ? 0 : undefined}>
      <Fade show={!step}>
        <h4 style={at([6, 8])}>{t('Başla', 'Get started')}</h4>
        <Button box={[6, 22, 26, 12]} primary>{t('Yeni plan', 'New plan')}</Button>
        <Button box={[35, 22, 30, 12]}>{t('Excel’den al', 'Import from Excel')}</Button>
        <p style={at([6, 42])}>{t('Önce denemek istersen:', 'To try it first:')}</p>
        <Button box={[6, 52, 42, 12]} on={done}>{t('örnek lise', 'sample high school')}</Button>
      </Fade>
      <Fade show={step > 0}>
        <Button box={[3, 3, 34, 11]} primary={step < 3} on={step === 1 && done}>{t('Program oluştur', 'Create timetable')}</Button>
        <Button box={[40, 3, 48, 11]} primary={step === 3} on={step === 3 && done}>{t('Az değiştirerek iyileştir', 'Improve with few changes')}</Button>
        <Week cards={cards((_, i) => ({
          hidden: step === 0 || (step === 1 && !done),
          // The dragged lesson lands on one that has to make way.
          ...(i === 4 && moved && { day: 2, pin: true, lifted: step === 2 }),
          ...(i === 6 && moved && (step === 3 && done ? { day: 2, hour: 3 } : { bad: true, hour: 2.5 })),
        }))} />
      </Fade>
      <Pointer {...[{ x: 36, y: 59 }, { x: 24, y: 10 }, done ? { x: 52, y: 68 } : { x: 33, y: 68 }, { x: 72, y: 10 }][step]} press={done && step !== 2} />
    </Screen>
  )
}

const DATA: { tab: string; rows: [string, string][] }[] = [
  { tab: t('Genel', 'General'), rows: [[t('Okul', 'School'), t('Atatürk Lisesi', 'Hill High School')], [t('Günler', 'Days'), t('Pzt – Cum', 'Mon – Fri')], [t('Saatler', 'Hours'), '09:00 – 17:50'], [t('Öğle arası', 'Lunch'), '12:50']] },
  { tab: t('Öğretmenler', 'Teachers'), rows: [['A. Kaya', t('Salı gelemez', 'Not on Tuesdays')], ['B. Demir', t('En çok 6 saat', 'At most 6 hours')], ['C. Aydın', t('1 boş gün', '1 day off')], ['D. Koç', '–']] },
  { tab: t('Mekân, grup', 'Rooms, groups'), rows: [[t('Derslik 1', 'Room 1'), t('32 kişilik', '32 seats')], [t('Laboratuvar', 'Laboratory'), t('24 kişilik', '24 seats')], ['9-A', t('29 öğrenci', '29 students')], ['9-B', t('30 öğrenci', '30 students')]] },
  { tab: t('Dersler', 'Lessons'), rows: [[t('9-A Matematik', '9-A Maths'), '2, 2, 1'], [t('9-B Matematik', '9-B Maths'), '2, 2, 1'], [t('9-A Fizik', '9-A Physics'), '2'], [t('9-B Müzik', '9-B Music'), '1']] },
]

const Data: Scene = ({ step, done }) => (
  <Screen tab={1}>
    {DATA.map((part, i) => <Button key={part.tab} box={[3 + i * 24, 3, 22.5, 11]} on={i === step}>{part.tab}</Button>)}
    {DATA.map((part, i) => (
      <Fade key={part.tab} show={i === step}>
        {part.rows.map(([name, value], r) => (
          <div key={name} className={cls('row', i === step && 'in')} style={at([3, 20 + r * 19, 94, 16], { '--n': r })}><b>{name}</b><span>{value}</span></div>
        ))}
      </Fade>
    ))}
    <Fade show={step === 4}>
      <div className="sheet-file" style={at([3, 20, 44, 72])}>
        <b>Excel</b>
        {Array.from({ length: 18 }, (_, i) => <i key={i} />)}
      </div>
      <div className={cls('arrow', done && 'go')} style={at([48.5, 50, 8])}>→</div>
      {DATA[1].rows.map(([name], r) => <div key={name} className={cls('row', done && 'in')} style={at([58, 20 + r * 19, 39, 16], { '--n': r })}><b>{name}</b><span className="tick">✓</span></div>)}
    </Fade>
    <Pointer {...(step < 4 ? { x: 14 + step * 24, y: 9 } : { x: 30, y: 60 })} press={!done && step < 4} />
  </Screen>
)

const Timetable: Scene = ({ step, done }) => (
  <Screen tab={0}>
    <Fade show={step === 0}>
      <Button box={[3, 3, 24, 11]}>{t('2 dakika', '2 minutes')}</Button>
      <Button box={[30, 3, 34, 11]} primary on={done}>{t('Program oluştur', 'Create timetable')}</Button>
      <div className={cls('meter', done && 'full')} style={at([68, 6.5, 28, 4])}><i /></div>
    </Fade>
    <Fade show={step === 1}>
      {[t('Grup', 'Group'), t('Öğretmen', 'Teacher'), t('Mekân', 'Room')].map((x, i) => <Button key={x} box={[3 + i * 22, 3, 20, 11]} on={done && i === 1}>{x}</Button>)}
    </Fade>
    <Fade show={step === 2}>
      <Button box={[3, 3, 48, 11]} primary on={done}>{t('Az değiştirerek iyileştir', 'Improve with few changes')}</Button>
      <span className={cls('note', done ? 'good' : 'bad')} style={at([55, 5.5])}>{done ? t('✓ Hazır', '✓ Ready') : t('1 kural ihlali', '1 broken rule')}</span>
    </Fade>
    <Fade show={step < 3}>
      <Week cards={cards((c, i) => ({
        // Before it is solved, lessons lie on top of each other.
        ...(step === 0 && !done && { day: (i * 3) % 4, hour: (i % 3) + (i % 2) * 0.25, bad: i % 3 === 0 }),
        dim: step === 1 && done && c.subject !== 'math',
        ...(step === 2 && !done && i === 6 && { hour: 1.3, bad: true }),
      }))} />
    </Fade>
    <Fade show={step === 3}>
      <Button box={[3, 3, 30, 11]} on>{t('Alternatifler', 'Alternatives')}</Button>
      {[0, 1, 2].map(n => (
        <div key={n} className={cls('option', done && n === 1 && 'chosen')} style={at([3 + n * 32, 22, 30, 62])}>
          <b>{t(`${n + 1}. program`, `Timetable ${n + 1}`)}</b>
          <div>{Array.from({ length: 20 }, (_, i) => <i key={i} style={(i * (n + 3) + n) % 7 < 4 ? { '--hue': [215, 25, 165, 330][(i + n) % 4] } as CSSProperties : undefined} />)}</div>
          <small>{t(`${[9, 4, 7][n]} boş saat`, `${[9, 4, 7][n]} free hours`)}</small>
        </div>
      ))}
    </Fade>
    <Pointer {...[{ x: 50, y: 10 }, { x: 36, y: 10 }, { x: 30, y: 10 }, { x: 52, y: 70 }][step]} press={done} />
  </Screen>
)

const EXAMS: [Subject, number, number][] = [['math', 0, 0], ['history', 1, 1], ['physics', 2, 0], ['english', 3, 1], ['music', 4, 0]]
const SEATS = 24
const Exams: Scene = ({ step, done }) => (
  <Screen tab={2}>
    <Fade show={step === 0}>
      <h4 style={at([3, 4])}>{t('Tarih ve salonlar', 'Dates and rooms')}</h4>
      {Array.from({ length: 14 }, (_, i) => <Button key={i} box={[3 + (i % 7) * 13.5, 20 + Math.floor(i / 7) * 17, 12, 14]} on={i % 7 < 5 && (done || i < 2)}>{18 + i}</Button>)}
      {['09:00', '11:00', '14:00'].map((x, i) => <Button key={x} box={[3 + i * 22, 62, 20, 13]} on={done || i < 1}>{x}</Button>)}
    </Fade>
    <Fade show={step === 1}>
      <h4 style={at([3, 4])}>{t('Sınav listesi', 'List of exams')}</h4>
      {(['9-A', '9-B', '9-C'] as const).map((g, i) => (
        <div key={g} className={cls('row in', done && i > 0 && 'merged')} style={at([3, 20 + (done ? 0 : i * 19), 94, 16], { '--n': 0, zIndex: 3 - i })}>
          <b>{done && !i ? '9-A, 9-B, 9-C' : g} {SUBJECTS.math[0]}</b><span>{done && !i ? t('ortak sınav', 'shared exam') : t('ayrı sınav', 'own exam')}</span>
        </div>
      ))}
      <Button box={[3, 80, 52, 13]} on={done}>{t('Şubelere ortak sınav yap', 'Share exams')}</Button>
    </Fade>
    <Fade show={step === 2}>
      <Button box={[3, 3, 42, 11]} primary on={done}>{t('Sınav programı oluştur', 'Create exam timetable')}</Button>
      <Week cards={EXAMS.map(([subject, day, hour]) => ({ subject, day, hour: hour * 2 + 0.5, hidden: step < 2 || (step === 2 && !done) }))} />
    </Fade>
    <Fade show={step === 3}>
      <h4 style={at([3, 4])}>{t('Oturma planı', 'Seating')}</h4>
      <span className={cls('note', done && 'good')} style={at([42, 5.5])}>{done ? t('✓ Sınavlar karışık', '✓ Exams are mixed') : t('Yan yana aynı sınav', 'Same exam side by side')}</span>
      <div className="front-row" style={at([20, 17, 60])}>{t('Tahta', 'Front')}</div>
      {/* The same students change places: rows of one exam become alternating ones. */}
      {Array.from({ length: SEATS }, (_, i) => {
        const [row, column] = [Math.floor(i / 6), i % 6]
        const swap = done && column % 2 === 1
        return <span key={i} className="seat" style={at([3 + column * 15.8, 27 + (swap ? row ^ 1 : row) * 17.5, 14, 14], { '--hue': [215, 25][row % 2], '--n': column })}>{'AB'[row % 2]}</span>
      })}
    </Fade>
    <Pointer {...[{ x: 60, y: 46 }, { x: 45, y: 87 }, { x: 36, y: 10 }, { x: 92, y: 10 }][step]} press={done && step < 3} />
  </Screen>
)

const STAFF = ['A. Kaya', 'B. Demir', 'C. Aydın', 'D. Koç', 'E. Şen', 'F. Ak', 'G. Tan', 'H. Er', 'I. Can', 'J. Oz']
const Manage: Scene = ({ step, done }) => (
  <Screen tab={3}>
    <Fade show={step === 0}>
      <Button box={[3, 3, 36, 11]} primary on={done}>{t('Nöbetleri dağıt', 'Hand out turns')}</Button>
      {[t('Bahçe', 'Yard'), t('Koridor', 'Corridor')].map((place, r) => (
        <div key={place}>
          <b className="label" style={at([3, 28 + r * 30])}>{place}</b>
          {Array.from({ length: 4 }, (_, d) => (
            <span key={d} className="slot" style={at([21 + d * 19.3, 22 + r * 30, 18, 24])}>
              <span className={cls('person', step === 0 && done && 'in')} style={{ '--n': d + r * 4 } as CSSProperties}>{STAFF[d + r * 4]}</span>
            </span>
          ))}
        </div>
      ))}
    </Fade>
    <Fade show={step === 1 || step === 2}>
      <Button box={[3, 3, 28, 11]} on={step === 1 && done}>A. Kaya</Button>
      <span className={cls('note bad', 'pop', (step === 2 || done) && 'in')} style={at([34, 5.5])}>{t('bugün yok', 'away today')}</span>
      <Fade show={step === 2}><Button box={[56, 3, 41, 11]} primary on={done}>{t('Boş dersleri dağıt', 'Find substitutes')}</Button></Fade>
      {(['09:00', '11:00', '14:00'] as const).map((hour, i) => {
        const covered = step === 2 && done
        const open = step === 2 || done
        return (
          <div key={hour} className={cls('row in', open && !covered && 'open', covered && 'covered')} style={at([3, 22 + i * 25, 94, 20], { '--n': i })}>
            <b>{hour} · {['9-A', '10-B', '11-A'][i]} {SUBJECTS.math[0]}</b>
            <span className="swap" key={covered ? 'c' : open ? 'o' : 'k'}>{covered ? `→ ${STAFF[i + 1]}` : open ? t('boş', 'nobody') : 'A. Kaya'}</span>
          </div>
        )
      })}
    </Fade>
    <Fade show={step === 3}>
      <h4 style={at([3, 4])}>{t('Mekânlar ne kadar dolu?', 'How full are the rooms?')}</h4>
      {[92, 78, 64, 40].map((n, i) => (
        <div key={n}>
          <b className="label" style={at([3, 23 + i * 18])}>{t('Derslik', 'Room')} {i + 1}</b>
          <div className="level" style={at([25, 24 + i * 18, 60, 6])}><i style={{ width: step === 3 && done ? `${n}%` : 0 }} /></div>
          <span className="label" style={at([88, 23 + i * 18])}>{t(`%${n}`, `${n}%`)}</span>
        </div>
      ))}
    </Fade>
    <Pointer {...[{ x: 32, y: 10 }, { x: 22, y: 10 }, { x: 84, y: 10 }, { x: 94, y: 92 }][step]} press={done && step < 3} />
  </Screen>
)

const FILES: [string, string, number][] = [['XLSX', t('Excel indir', 'Download Excel'), 145], ['PDF', t('Yazdır / PDF', 'Print / PDF'), 5], ['ICS', t('Takvime ekle', 'Add to calendar'), 215], ['JSON', t('Yedek indir', 'Download backup'), 45]]
const Share: Scene = ({ step, done }) => (
  <Screen tab={0}>
    <div className="option" style={at([4, 22, 34, 56])}>
      <b>{t('Programın', 'Your timetable')}</b>
      <div>{Array.from({ length: 20 }, (_, i) => <i key={i} style={(i * 3) % 7 < 4 ? { '--hue': [215, 25, 165, 330][i % 4] } as CSSProperties : undefined} />)}</div>
    </div>
    {FILES.map(([kind, name], i) => (
      <div key={kind} className={cls('row in target', i === step && done && 'chosen')} style={at([56, 5 + i * 23.5, 41, 19], { '--n': 0 })}><b>{name}</b></div>
    ))}
    {FILES.map(([kind, , hue], i) => (
      <span key={kind} className={cls('file', i === step && 'show')} style={at(i === step && done ? [47, 7.5 + i * 23.5] : [17, 44], { '--hue': hue })}>{kind}</span>
    ))}
  </Screen>
)

export const SCENES = { start: Start, data: Data, timetable: Timetable, exams: Exams, manage: Manage, share: Share }
