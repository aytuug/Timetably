import { useEffect, useMemo, useState } from 'react'
import { Footer, GUIDE, Highlights } from './About'
import { readBackup, writeBackup, type Restored } from './backup'
import { download } from './files'
import { ImportButton, readExcel } from './ImportButton'
import { language, t } from './language'
import { errorText } from './labels'
import { EMPTY_PLAN } from './logic'
import { timetableOf, type Plan } from './plan'
import { SettingsButton } from './SettingsButton'
import { createPlan, deletePlan, listPlans } from './store'
import type { PlanInput, Timetable } from './types'

const sample = async (file: Promise<{ default: unknown }>) => {
  const input = (await file).default as PlanInput
  return language === 'en' ? (await import('./samples/english')).inEnglish(input) : input
}

export function PlanList() {
  const [plans, setPlans] = useState<Plan[]>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const load = () => listPlans().then(setPlans, e => setError(errorText(e)))
  useEffect(() => {
    document.title = t('Timetably · Ücretsiz ders programı oluşturucu', 'Timetably · Free timetable maker')
    void load()
  }, [])

  async function open(input: PlanInput | Promise<PlanInput>) {
    setBusy(true)
    try {
      location.hash = `#/plan/${(await createPlan({ input: await input })).id}`
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  async function restore(backups: Restored[]) {
    if (!backups.length) return
    let id = ''
    // The first one is saved last, to be at the top of the list.
    for (const backup of [...backups].reverse()) id = (await createPlan(backup)).id
    if (backups.length === 1) location.hash = `#/plan/${id}`
    else await load()
  }

  async function remove(plan: Plan) {
    if (!confirm(t(`“${plan.input.name}” kalıcı olarak silinsin mi?`, `Delete “${plan.input.name}” for good?`))) return
    await deletePlan(plan.id).catch(e => setError(errorText(e)))
    await load()
  }

  return (
    <main className="list">
      <header>
        <SettingsButton />
        <h1>Timetably</h1>
        <p className="tagline">{t('Üniversiteler ve okullar için ücretsiz ders programı oluşturucu', 'Free timetable maker for universities and schools')}</p>
        <p>
          {t('Bölümünün ya da okulunun verilerini gir, ders ve sınav programını oluştur, elle düzelt, Excel olarak indir.', "Enter your department's or school's data, create timetables for lessons and exams, adjust them by hand, download them as Excel.")}
        </p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <section>
        <h2>{t('Başla', 'Start')}</h2>
        <div className="actions">
          <button className="primary" disabled={busy} onClick={() => open(EMPTY_PLAN)}>{t('Yeni plan', 'New plan')}</button>
          <ImportButton label={t("Excel'den al", 'Import from Excel')} accept=".xlsx" disabled={busy} read={readExcel} onRead={open} />
          <ImportButton label={t('Yedekten aç', 'Open a backup')} accept=".json" disabled={busy} read={readBackup} onRead={restore} />
          <button onClick={async () => download(t('Ders Programı Şablonu', 'Timetable Template'), (await import('./excel/data')).templateWorkbook())}>
            {t('Excel şablonunu indir', 'Download the Excel template')}
          </button>
        </div>
        <p className="hint">
          {t('Önce denemek istersen:', 'To try it out first:')}{' '}
          <button className="link" disabled={busy}
            onClick={() => open(sample(import('./samples/high-school.json')))}>{t('örnek lise', 'sample high school')}</button>
          {t(' ya da ', ' or ')}
          <button className="link" disabled={busy}
            onClick={() => open(sample(import('./samples/university.json')))}>{t('örnek üniversite', 'sample university')}</button>
        </p>
        <p><a href={GUIDE}>{t('Rehber: adım adım nasıl kullanılır?', 'Guide: how to use it, step by step')}</a></p>
      </section>
      {plans && plans.length > 0 && (
        <section>
          <h2>{t('Planların', 'Your plans')}</h2>
          <ul>{plans.map(plan => <Row key={plan.id} plan={plan} onRemove={() => remove(plan)} />)}</ul>
          <div className="actions">
            <button onClick={() => download(t(`Timetably yedek ${new Date().toLocaleDateString('sv')}`, `Timetably backup ${new Date().toLocaleDateString('sv')}`), writeBackup(plans), 'json')}>
              {plans.length > 1 ? t('Hepsini yedekle', 'Back up all') : t('Yedek indir', 'Download backup')}
            </button>
          </div>
        </section>
      )}
      <Highlights />
      <p className="hint">
        {t('Verilerin bu bilgisayardan çıkmaz; planlar yalnızca bu tarayıcıda saklanır. Tarayıcı geçmişini ve site verilerini silersen planlar da silinir, bu yüzden ara sıra yedek indir.', 'Your data never leaves this computer; plans are kept in this browser only. Clearing the browser history and site data deletes them too, so download a backup now and then.')}
      </p>
      <Footer />
    </main>
  )
}

function Row({ plan, onRemove }: { plan: Plan; onRemove: () => void }) {
  const timetable = useMemo(() => timetableOf(plan), [plan])
  return (
    <li>
      <a href={`#/plan/${plan.id}`}>{plan.input.name}</a>
      <Status timetable={timetable} />
      <time dateTime={new Date(plan.updatedAt).toISOString()}>
        {new Date(plan.updatedAt).toLocaleString(t('tr', 'en-GB'), { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
      <button className="quiet" aria-label={t(`${plan.input.name} planını sil`, `Delete ${plan.input.name}`)} onClick={onRemove}>{t('Sil', 'Delete')}</button>
    </li>
  )
}

export function Status({ timetable, solving }: { timetable?: Pick<Timetable, 'valid' | 'missing'>; solving?: boolean }) {
  const [kind, text] =
    solving ? ['solving', t('Çözülüyor', 'Solving')]
    : !timetable ? ['draft', t('Taslak', 'Draft')]
    : timetable.missing ? ['bad', t('Yerleşmemiş olan var', 'Some have no place')]
    : timetable.valid ? ['solved', t('Hazır', 'Ready')]
    : ['bad', t('Kural ihlali var', 'Rules broken')]
  return <span className={`status ${kind}`}>{text}</span>
}
