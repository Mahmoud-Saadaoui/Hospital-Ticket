import { Button } from '@radix-ui/themes';
import { ArrowRightIcon } from '@radix-ui/react-icons';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import heroImage from '../assets/hero.jpg';
import '../styles/landing.css';
import TicketStub from '../components/common/TicketStub';
import AppointmentStatusBadge from '../components/appointments/AppointmentStatusBadge';
import { useSpecialties } from '../hooks/useSpecialties';
import { useFeaturedDoctors } from '../hooks/useDoctors';
import { useClinic, useClinicBranding } from '../hooks/useClinic';
import useReveal from '../hooks/useReveal';
import {
  getSpecialtyDisplayName,
  shouldShowSpecialtySelector,
} from '../utils/specialtyUi';

const PREVIEW_SLOTS = ['09:00', '09:30', '10:30', '11:15'];
const PREVIEW_PICKED = '10:30';

// Decorative QR-like pattern for the preview ticket (not a real code):
// three finder squares in the corners, deterministic noise elsewhere.
const QR_SIZE = 11;
const isFinder = (x, y) =>
  [[0, 0], [QR_SIZE - 3, 0], [0, QR_SIZE - 3]].some(
    ([fx, fy]) => x >= fx && x < fx + 3 && y >= fy && y < fy + 3
  );
const QR_CELLS = Array.from({ length: QR_SIZE * QR_SIZE }, (_, index) => {
  const x = index % QR_SIZE;
  const y = Math.floor(index / QR_SIZE);
  const near = [[0, 0], [QR_SIZE - 3, 0], [0, QR_SIZE - 3]].some(
    ([fx, fy]) => x >= fx - 1 && x <= fx + 3 && y >= fy - 1 && y <= fy + 3
  );
  const on = isFinder(x, y) || (!near && (x * 7 + y * 13 + x * y) % 5 < 2);
  return on ? { x, y } : null;
}).filter(Boolean);
const PreviewQr = () => (
  <svg viewBox={`0 0 ${QR_SIZE} ${QR_SIZE}`} className="preview-qr" aria-hidden="true">
    {QR_CELLS.map(({ x, y }) => (
      <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" />
    ))}
  </svg>
);

const initialsOf = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'DR';

const Arrow = () => <ArrowRightIcon className="rtl-flip" width="18" height="18" aria-hidden="true" />;

const SectionError = ({ message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <div className="landing-state landing-state--error" role="alert">
      <p>{message}</p>
      <Button type="button" variant="soft" color="red" onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </div>
  );
};

const Home = () => {
  const { t, i18n } = useTranslation();
  const language = (i18n.resolvedLanguage || i18n.language || 'fr').split('-')[0];
  const revealRef = useReveal();
  const branding = useClinicBranding();
  const contact = useClinic().data?.contact || {};

  const specialtiesQuery = useSpecialties();
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const specialtyMode = specialtiesQuery.data?.data?.config?.specialtyMode;
  const showSpecialties = shouldShowSpecialtySelector(specialtyMode, specialties.length);

  const doctorsQuery = useFeaturedDoctors(4);
  const doctors = doctorsQuery.data?.data?.doctors || [];

  const previewSpecialty =
    getSpecialtyDisplayName(specialties[0], language) || t('home.previewSpecialty');
  const contactRows = [
    ['contactPhone', contact.phone, contact.phone && `tel:${contact.phone.replace(/\s+/g, '')}`],
    ['contactEmail', contact.email, contact.email && `mailto:${contact.email}`],
    ['contactAddress', contact.address, null],
  ].filter(([, value]) => value);

  const steps = [1, 2, 3].map((n) => ({
    n,
    title: t(`home.step${n}Title`),
    text: t(`home.step${n}Text`),
  }));

  return (
    <main className="landing" ref={revealRef}>
      {/* 1. Hero: proverb and promise beside the building, the product floating on it */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__intro">
          <h1 id="hero-title" className="hero__title">
            <span>{t('home.proverbA')}</span>{' '}
            <span className="hero__title-accent">{t('home.proverbB')}</span>
          </h1>
          <div className="hero__aside">
            <p className="hero__lead">{t('home.lead')}</p>
            <ul className="hero__benefits">
              {['benefit1', 'benefit2', 'benefit3'].map((key) => (
                <li key={key}>
                  <span className="preview-check" aria-hidden="true" />
                  {t(`home.${key}`)}
                </li>
              ))}
            </ul>
            <div className="hero__actions">
              <Button asChild size="3" radius="full" className="tap">
                <Link to="/doctors">
                  {t('home.ctaBook')} <Arrow />
                </Link>
              </Button>
              <Button asChild size="3" radius="full" variant="ghost" color="gray" className="tap">
                <Link to="/doctors">{t('home.ctaDoctors')}</Link>
              </Button>
            </div>
          </div>
        </div>

        <div className="hero__stage">
          <img
            className="hero__photo"
            src={heroImage}
            alt={t('home.heroImageAlt')}
            width="720"
            height="540"
            fetchPriority="high"
          />

          <div className="hero__preview" aria-label={t('home.previewLabel')} role="img">
            <div inert className="hero__floats">
              <TicketStub
                className="hero__float hero__float--ticket"
                main={
                  <div className="preview-ticket">
                    <div className="preview-ticket__head">
                      <span>{t('home.previewTicket')}</span>
                      <AppointmentStatusBadge status="booked" />
                    </div>
                    <p className="preview-ticket__time">
                      <bdi dir="ltr">{PREVIEW_PICKED}</bdi>
                    </p>
                    <p className="preview-ticket__meta">
                      {t('home.previewDay')} · {previewSpecialty}
                    </p>
                  </div>
                }
                stub={
                  <div className="preview-ticket__stub">
                    <PreviewQr />
                    <span dir="ltr">AS-7Q4K-0921</span>
                  </div>
                }
              />

              <div className="hero__float hero__float--slots">
                <p className="preview-label">{t('home.previewSlots')}</p>
                <div className="preview-slots">
                  {PREVIEW_SLOTS.map((slot) => (
                    <Button
                      key={slot}
                      type="button"
                      size="1"
                      tabIndex={-1}
                      variant={slot === PREVIEW_PICKED ? 'solid' : 'soft'}
                    >
                      <bdi dir="ltr">{slot}</bdi>
                    </Button>
                  ))}
                </div>
              </div>

              <div className="hero__float hero__float--scan">
                <span className="preview-check" aria-hidden="true" />
                <span>{t('home.previewScan')}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Time saved: the same visit, without and with booking */}
      <section className="compare" aria-labelledby="compare-title">
        <div className="compare__head">
          <h2 id="compare-title" data-reveal>{t('home.compareTitle')}</h2>
          <p data-reveal style={{ '--i': 1 }}>{t('home.compareText')}</p>
        </div>

        <div className="compare__rows">
          {[
            { id: 'before', title: t('home.compareBefore'), keys: ['compareBefore1', 'compareBefore2', 'compareBefore3'] },
            { id: 'after', title: t('home.compareAfter', { name: branding.name }), keys: ['compareAfter1', 'compareAfter2', 'compareAfter3'] },
          ].map((row, rowIndex) => (
            <div key={row.id} className={`timeline timeline--${row.id}`} data-reveal style={{ '--i': rowIndex }}>
              <h3>{row.title}</h3>
              <div className="timeline__bar" aria-hidden="true">
                {row.keys.map((key) => (
                  <span key={key} />
                ))}
              </div>
              <ol>
                {row.keys.map((key) => (
                  <li key={key}>{t(`home.${key}`)}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>

        <dl className="compare__stats">
          <div data-reveal>
            <dt>{t('home.statBookLabel')}</dt>
            <dd>{t('home.statBookValue')}</dd>
          </div>
          <div data-reveal style={{ '--i': 1 }}>
            <dt>{t('home.statTripLabel')}</dt>
            <dd>{t('home.statTripValue')}</dd>
          </div>
        </dl>
      </section>

      {/* 3. How it works: one long ticket, three stubs */}
      <section className="steps" aria-labelledby="steps-title">
        <h2 id="steps-title" className="steps__title" data-reveal>
          {t('home.stepsTitle')}
        </h2>
        <ol className="steps__strip" data-reveal>
          {steps.map((step) => (
            <li key={step.n} className="steps__stub" data-reveal style={{ '--i': step.n }}>
              <span className="steps__number" aria-hidden="true">
                0{step.n}
              </span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 4. Specialties: a typographic index, opened by its count */}
      {(showSpecialties || specialtiesQuery.isLoading || specialtiesQuery.isError) && (
        <section className="index" aria-labelledby="index-title">
          <div className="index__count" data-reveal>
            <p id="index-title">
              {specialties.length > 0 && <strong>{specialties.length}</strong>}
              <span>{t(specialties.length > 0 ? 'home.specialtiesLabel' : 'patient.specialties')}</span>
            </p>
            <Link to="/doctors" className="text-link">
              {t('home.specialtiesAll')} <Arrow />
            </Link>
          </div>

          <div className="index__list">
            {specialtiesQuery.isLoading && (
              <div className="skeleton-lines" role="status" aria-label={t('common.loading')}>
                <span /> <span /> <span />
              </div>
            )}
            {specialtiesQuery.isError && (
              <SectionError
                message={t('home.specialtiesError')}
                onRetry={() => specialtiesQuery.refetch()}
              />
            )}
            {specialtiesQuery.isSuccess && specialties.length === 0 && (
              <p className="landing-state">{t('home.specialtiesEmpty')}</p>
            )}
            {specialties.length > 0 && (
              <ul>
                {specialties.map((specialty, index) => (
                  <li key={specialty._id} data-reveal style={{ '--i': index }}>
                    <Link to={`/doctors?specialty=${encodeURIComponent(specialty._id)}`}>
                      {getSpecialtyDisplayName(specialty, language)}
                      <Arrow />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* 5. Doctors: a staggered row of portraits */}
      <section className="team" aria-labelledby="team-title">
        <div className="team__head" data-reveal>
          <h2 id="team-title">{t('home.doctorsTitle')}</h2>
          <Link to="/doctors" className="text-link">
            {t('home.doctorsAll')} <Arrow />
          </Link>
        </div>

        {doctorsQuery.isLoading && (
          <div className="team__row" role="status" aria-label={t('common.loading')}>
            {[0, 1, 2].map((key) => (
              <div key={key} className="team__member team__member--skeleton">
                <span className="team__photo" />
                <span className="skeleton-text" />
              </div>
            ))}
          </div>
        )}
        {doctorsQuery.isError && (
          <SectionError message={t('home.doctorsError')} onRetry={() => doctorsQuery.refetch()} />
        )}
        {doctorsQuery.isSuccess && doctors.length === 0 && (
          <p className="landing-state">{t('home.doctorsEmpty')}</p>
        )}
        {doctors.length > 0 && (
          <ul className="team__row">
            {doctors.map((doctor, index) => (
              <li key={doctor.id} className="team__member" data-reveal style={{ '--i': index }}>
                <Link to={`/doctors/${doctor.id}`} state={{ doctor }}>
                  {doctor.profilePhoto?.url ? (
                    <img className="team__photo" src={doctor.profilePhoto.url} alt="" loading="lazy" />
                  ) : (
                    <span className="team__photo team__photo--initials" aria-hidden="true">
                      {initialsOf(doctor.fullName)}
                    </span>
                  )}
                  <span className="team__name">{doctor.fullName}</span>
                  <span className="team__specialty">
                    {getSpecialtyDisplayName(doctor.specialty, language)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 6. Closing: the ticket itself is the call to action */}
      <section className="closing" aria-labelledby="closing-title">
        <TicketStub
          layout="row"
          className="closing__ticket"
          data-reveal
          main={
            <div className="closing__main">
              <h2 id="closing-title">{t('home.closingTitle')}</h2>
              <p>{t('home.closingText')}</p>
              <Button asChild size="3" radius="full" className="tap">
                <Link to="/doctors">
                  {t('home.ctaBook')} <Arrow />
                </Link>
              </Button>
            </div>
          }
          stub={
            <div className="closing__stub">
              <p className="closing__brand">{branding.name}</p>
              {contactRows.length > 0 && (
                <dl aria-label={t('home.contactTitle')}>
                  {contactRows.map(([key, value, href]) => (
                    <div key={key}>
                      <dt>{t(`home.${key}`)}</dt>
                      <dd>
                        {href ? (
                          <a href={href}>
                            <bdi>{value}</bdi>
                          </a>
                        ) : (
                          <bdi>{value}</bdi>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          }
        />
      </section>
    </main>
  );
};

export default Home;
