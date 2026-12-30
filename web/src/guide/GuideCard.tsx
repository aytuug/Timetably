import { GUIDE } from '../About'
import { t } from '../language'
import './guide.css'
import { usePlay } from './play'
import { SCENES } from './scenes'

/** The way to the guide on the home page: with a moving picture for newcomers, a slim line for everybody else. */
export function GuideCard({ slim }: { slim: boolean }) {
  return (
    <section className={slim ? 'guide-card slim' : 'guide-card'}>
      <div>
        <h2>{slim ? t('Timetably ile neler yapabilirsin?', 'What can you do with Timetably?') : t('İlk kez mi buradasın?', 'Is this your first time here?')}</h2>
        <p>{slim ? t('Sınavlar, nöbet, boş dersler: altı adımlık canlandırmalı rehber.', 'Exams, supervision, substitutes: an animated guide in six steps.') : t('Altı kısa canlandırmayla nasıl kullanıldığını gör.', 'See how it works in six short animations.')}</p>
        <a href={GUIDE} className="cta">{t('Rehberi aç', 'Open the guide')} <span aria-hidden="true">→</span></a>
      </div>
      {!slim && <Preview />}
    </section>
  )
}

function Preview() {
  // Without the first step, which shows the page one is on already.
  const { step, done, playing, setPlaying, picture } = usePlay(3, 3600)
  return (
    <div className="picture" ref={picture}>
      <SCENES.start step={step + 1} done={done} />
      <button className="play" onClick={() => setPlaying(!playing)} aria-label={playing ? t('Canlandırmayı durdur', 'Pause the animation') : t('Canlandırmayı oynat', 'Play the animation')}>{playing ? '❚❚' : '▶'}</button>
    </div>
  )
}
