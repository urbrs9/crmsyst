import React from 'react';
import {
  ArrowUpRight, Barcode, ChartSpline, CircleHelp, House, Lightbulb, Rocket, ShieldCheck, ShoppingBag, UsersRound, Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../lib/utils';
import type { TabId } from '../lib/navigation';
import { LOW_MARGIN_THRESHOLD, LOW_STOCK_THRESHOLD, MAX_PHOTOS } from '../lib/inventory';
import { CRITICAL_RUNWAY_DAYS, LOW_VARIANT_QTY, RUN_RATE_WINDOW_DAYS, VELOCITY_WINDOW_DAYS } from '../lib/analytics';
import { LOCKOUT_MS, MAX_LOGIN_ATTEMPTS, PASSWORD_MIN } from '../lib/auth';
import { BACKUP_PASSWORD_MIN } from '../lib/backup';
import { REMEMBER_DAYS } from '../lib/remember';
import { BACKUP_WARN_DAYS } from '../lib/security';

interface InstructionsPageProps {
  onNavigate: (tab: TabId) => void;
}

/* ---------------- Small building blocks ---------------- */

const TOPICS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'start', label: 'Початок роботи', icon: Rocket },
  { id: 'sales', label: 'Продажі', icon: ShoppingBag },
  { id: 'inventory', label: 'Склад', icon: Warehouse },
  { id: 'barcodes', label: 'Штрихкоди й етикетки', icon: Barcode },
  { id: 'customers', label: 'Клієнти', icon: UsersRound },
  { id: 'overview', label: 'Огляд', icon: House },
  { id: 'forecasts', label: 'Прогнози', icon: ChartSpline },
  { id: 'security', label: 'Безпека й бекапи', icon: ShieldCheck },
  { id: 'faq', label: 'Поширені питання', icon: CircleHelp },
];

const jumpTo = (id: string) => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(`help-${id}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
};

const Topic: React.FC<{ id: string; title: string; icon: LucideIcon; lead: string; children: React.ReactNode; open?: { tab: TabId; label: string }; onNavigate: (t: TabId) => void }> = ({
  id, title, icon: Icon, lead, children, open, onNavigate,
}) => (
  <section id={`help-${id}`} aria-labelledby={`help-${id}-title`} className="card p-5 sm:p-7 scroll-mt-24">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <span className="mt-0.5 size-10 shrink-0 rounded-2xl bg-brand-accent/15 text-brand-accent-dark flex items-center justify-center">
          <Icon size={20} />
        </span>
        <div className="min-w-0">
          <h2 id={`help-${id}-title`} className="text-lg sm:text-xl font-bold tracking-[-0.02em]">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-brand-text/60 max-w-[62ch]">{lead}</p>
        </div>
      </div>
      {open && (
        <button
          type="button"
          onClick={() => onNavigate(open.tab)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-brand-accent/35 text-xs font-semibold text-brand-accent-dark hover:bg-brand-accent/10 transition-colors"
        >
          {open.label} <ArrowUpRight size={13} />
        </button>
      )}
    </div>
    <div className="mt-5 space-y-5 text-[0.95rem] leading-relaxed text-brand-text/85 max-w-[72ch]">{children}</div>
  </section>
);

/** A sub-heading inside a topic. */
const H: React.FC<{ children: React.ReactNode }> = ({ children }) => <h3 className="text-[0.95rem] font-bold text-brand-text mb-1.5">{children}</h3>;

/** Numbered list — only for real sequences of steps. */
const Steps: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ol className="space-y-2">
    {items.map((it, i) => (
      <li key={i} className="flex gap-3">
        <span className="mt-0.5 size-6 shrink-0 rounded-full bg-brand-primary text-brand-on-primary text-xs font-bold flex items-center justify-center tabular-nums">{i + 1}</span>
        <span>{it}</span>
      </li>
    ))}
  </ol>
);

const Bullets: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ul className="space-y-1.5">
    {items.map((it, i) => (
      <li key={i} className="flex gap-2.5">
        <span className="mt-[0.6rem] size-1.5 shrink-0 rounded-full bg-brand-accent-dark" aria-hidden />
        <span>{it}</span>
      </li>
    ))}
  </ul>
);

/** A formula written out in words, then in symbols. */
const Formula: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="rounded-xl border border-brand-accent/30 bg-brand-accent/8 px-4 py-3 font-semibold text-brand-text tabular-nums">{children}</div>
);

const Example: React.FC<{ title?: string; children: React.ReactNode }> = ({ title = 'Приклад', children }) => (
  <div className="rounded-xl border-l-4 border-brand-accent-dark bg-brand-card px-4 py-3 text-sm space-y-1 tabular-nums">
    <div className="font-bold text-brand-text">{title}</div>
    {children}
  </div>
);

const Tip: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="flex gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
    <Lightbulb size={16} className="shrink-0 mt-0.5" />
    <span>{children}</span>
  </p>
);

const B: React.FC<{ children: React.ReactNode }> = ({ children }) => <b className="font-semibold text-brand-text">{children}</b>;

/* ---------------- Page ---------------- */

const InstructionsPage: React.FC<InstructionsPageProps> = ({ onNavigate }) => {
  const nav = onNavigate;
  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Інструкції</h1>
        <p className="mt-1 text-sm text-brand-text/60 max-w-[62ch]">Коротко про те, як вести склад, читати показники та як Lavka рахує прогноз.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[14rem_minmax(0,1fr)] gap-6 items-start">
        {/* Table of contents */}
        <nav aria-label="Зміст інструкції" className="lg:sticky lg:top-24">
          <ul className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0 -mx-1 px-1">
            {TOPICS.map(t => (
              <li key={t.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => jumpTo(t.id)}
                  className={cn(
                    'w-full inline-flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-left whitespace-nowrap',
                    'text-brand-text/75 hover:text-brand-text hover:bg-brand-accent/12 transition-colors'
                  )}
                >
                  <t.icon size={16} className="shrink-0 text-brand-accent-dark" />
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-6 min-w-0">
          {/* ---------- Start ---------- */}
          <Topic id="start" title="Початок роботи" icon={Rocket} lead="Шість кроків, щоб запустити облік у магазині." onNavigate={nav}>
            <Steps
              items={[
                <>Зареєструйте магазин і власника. <B>Збережіть ключ відновлення</B> — без нього забутий пароль не повернути.</>,
                <>Додайте товари в <B>Склад та Ціни</B>. Щоб спершу спробувати, відкрийте <B>Налаштування → Дані → Завантажити демо-дані</B>.</>,
                <>Присвойте товарам штрихкоди й надрукуйте етикетки.</>,
                <>Вносьте кожен продаж у розділі <B>Продажі</B> — з нього рахуються всі звіти й прогнози.</>,
                <>Щодня перевіряйте <B>Огляд</B>, раз на тиждень — <B>Прогнози</B>: що закінчується і що лежить без руху.</>,
                <>Раз на тиждень робіть резервну копію: <B>Налаштування → Резервні копії</B>.</>,
              ]}
            />
            <Tip>
              Усі дані зберігаються лише в цьому браузері на цьому комп'ютері. Якщо очистити дані браузера, вони зникнуть — тому й потрібна резервна копія.
            </Tip>
            <div>
              <H>Корисне у верхній панелі</H>
              <Bullets
                items={[
                  <>☀ / ☾ — світла або темна тема. Вибір запам'ятовується.</>,
                  <><B>Заблокувати</B> — ховає екран за паролем, коли ви відходите від каси. Нічого не втрачається.</>,
                  <>Жовта кнопка <B>«Немає бекапу»</B> з'являється, якщо резервної копії не було понад {BACKUP_WARN_DAYS} днів.</>,
                ]}
              />
            </div>
          </Topic>

          {/* ---------- Sales ---------- */}
          <Topic
            id="sales"
            title="Продажі"
            icon={ShoppingBag}
            lead="Тут вносять, що продано, скільки і коли. Склад, огляд і прогнози оновлюються одразу."
            open={{ tab: 'sales', label: 'Відкрити продажі' }}
            onNavigate={nav}
          >
            <div>
              <H>Як внести продаж</H>
              <Steps
                items={[
                  <>Знайдіть товар у полі пошуку за назвою, розміром чи кольором — або відскануйте штрихкод: товар одразу потрапить у чек.</>,
                  <>Змініть кількість кнопками − і +, якщо потрібно. Більше, ніж є на складі, продати не вийде.</>,
                  <>За бажанням оберіть клієнта й спосіб оплати: готівка, картка або змішана.</>,
                  <>
                    Якщо продаж був раніше (наприклад, учора ввечері), у блоці <B>Коли продано</B> оберіть <B>Інша дата</B> і вкажіть дату й час.
                  </>,
                  <>Натисніть <B>Оформити продаж</B>. Залишок на складі зменшиться автоматично.</>,
                ]}
              />
            </div>
            <Bullets
              items={[
                <>
                  Знижка: діє <B>більша</B> з двох — знижка товару або персональна знижка клієнта. Вони не додаються одна до одної.
                </>,
                <>У чеку зберігається ціна й закупівельна вартість на момент продажу — пізніша зміна ціни не перепише історію.</>,
                <>Незавершений чек не зникає, якщо перейти в інший розділ чи заблокувати екран.</>,
              ]}
            />
            <div>
              <H>Повернення</H>
              <p>
                В <B>Історії продажів</B> натисніть <B>Повернення</B> біля чека й вкажіть, скільки одиниць повертають. Товар повернеться на склад, а сума
                відніметься від виручки дня, коли оформили повернення.
              </p>
            </div>
          </Topic>

          {/* ---------- Inventory ---------- */}
          <Topic
            id="inventory"
            title="Склад"
            icon={Warehouse}
            lead="Товари, розміри й кольори, залишки та ціни."
            open={{ tab: 'inventory', label: 'Відкрити склад' }}
            onNavigate={nav}
          >
            <div>
              <H>Як додати товар</H>
              <Steps
                items={[
                  <>Натисніть <B>Додати товар</B>.</>,
                  <>Вкажіть назву, артикул (SKU), категорію й бренд. Додайте до {MAX_PHOTOS} фото — перше буде головним.</>,
                  <>Введіть закупівельну ціну, роздрібну ціну і, за потреби, знижку у відсотках.</>,
                  <>
                    Додайте варіанти: кожна пара <B>розмір + колір</B> — окремий рядок зі своєю кількістю. Кнопка <B>Сітка розмірів</B> додає кілька розмірів
                    одразу.
                  </>,
                  <>Натисніть <B>Зберегти</B>.</>,
                ]}
              />
            </div>
            <div>
              <H>Ціна, прибуток і маржа</H>
              <p>Поки ви вводите ціни, Lavka одразу показує, скільки заробите з однієї речі:</p>
              <Formula>Ціна продажу = роздрібна ціна − знижка</Formula>
              <Formula>Прибуток = ціна продажу − закупівельна ціна</Formula>
              <Formula>Маржа = прибуток ÷ ціна продажу × 100%</Formula>
              <Example>
                <div>Закупівля 600 ₴, роздріб 1 200 ₴, знижка 10%.</div>
                <div>Ціна продажу 1 080 ₴ → прибуток 480 ₴ → маржа 44%.</div>
              </Example>
              <p className="mt-3">
                Маржа нижче {LOW_MARGIN_THRESHOLD}% підсвічується помаранчевим, від'ємна (продаж у збиток) — червоним.
              </p>
            </div>
            <div>
              <H>Статус наявності</H>
              <Bullets
                items={[
                  <><B>В наявності</B> — понад {LOW_STOCK_THRESHOLD} шт. разом по всіх розмірах.</>,
                  <><B>Закінчується</B> — {LOW_STOCK_THRESHOLD} шт. або менше.</>,
                  <><B>Немає в наявності</B> — 0 шт.</>,
                ]}
              />
            </div>
            <div>
              <H>Щоденна робота</H>
              <Bullets
                items={[
                  <><B>Пошук</B> знаходить товар за назвою, артикулом, брендом, розміром, кольором або штрихкодом — можна просто відсканувати етикетку.</>,
                  <><B>Фільтри</B>: категорія, бренд, наявність, маржа.</>,
                  <>Щоб змінити ціну, знижку чи залишки, натисніть олівець у рядку товару.</>,
                ]}
              />
            </div>
          </Topic>

          {/* ---------- Barcodes ---------- */}
          <Topic
            id="barcodes"
            title="Штрихкоди й етикетки"
            icon={Barcode}
            lead="У кожного розміру й кольору — свій штрихкод."
            open={{ tab: 'inventory', label: 'Відкрити склад' }}
            onNavigate={nav}
          >
            <Bullets
              items={[
                <>
                  <B>Згенерувати</B> — Lavka створить код EAN-13, що починається з «20». Такі коди призначені для внутрішнього використання магазином і не
                  збігаються із заводськими.
                </>,
                <>Якщо на товарі вже є заводський штрихкод — відскануйте або введіть його в поле штрихкоду.</>,
                <>
                  <B>Перевипустити</B> — замінює код на новий. Старий перестане розпізнаватися, тож надруковані етикетки доведеться переклеїти.
                </>,
              ]}
            />
            <div>
              <H>Як надрукувати етикетки</H>
              <Steps
                items={[
                  <>У рядку товару натисніть кнопку зі штрихкодом.</>,
                  <>У конструкторі ліворуч увімкніть, що показувати: назву магазину, товар, розмір і колір, ціну, штрихкод. Праворуч — прев'ю.</>,
                  <>Вкажіть кількість етикеток. Спочатку вона дорівнює залишку на складі.</>,
                  <>Натисніть <B>Друкувати етикетки</B>. Розмір етикетки — 58 × 40 мм.</>,
                ]}
              />
            </div>
          </Topic>

          {/* ---------- Customers ---------- */}
          <Topic id="customers" title="Клієнти" icon={UsersRound} lead="База покупців і їхні покупки." open={{ tab: 'customers', label: 'Відкрити клієнтів' }} onNavigate={nav}>
            <Bullets
              items={[
                <>Натисніть <B>Додати клієнта</B>: ім'я, телефон, за бажанням email, персональна знижка й нотатка.</>,
                <>
                  Оберіть формат: <B>У магазині</B> або <B>Онлайн-замовлення</B>. Для онлайну вкажіть, куди доставляти: місто, службу доставки й відділення або
                  адресу.
                </>,
                <>У таблиці видно, скільки разів клієнт купував, на яку суму і коли востаннє.</>,
              ]}
            />
          </Topic>

          {/* ---------- Overview ---------- */}
          <Topic
            id="overview"
            title="Огляд: що означають цифри"
            icon={House}
            lead="Головні показники за обраний період: сьогодні, 7 днів, 30 днів або весь час."
            open={{ tab: 'dashboard', label: 'Відкрити огляд' }}
            onNavigate={nav}
          >
            <Bullets
              items={[
                <><B>Виручка</B> — скільки заплатили клієнти після знижок, мінус повернення.</>,
                <><B>Валовий прибуток</B> — виручка мінус закупівельна вартість проданих речей.</>,
                <><B>Середня маржа</B> — яка частка виручки залишається вам як прибуток.</>,
                <><B>Залишки на складі</B> — скільки коштує весь товар на складі за закупівельними цінами.</>,
                <><B>Критичні залишки</B> — розміри й кольори, які закінчились або скоро закінчаться (як рахується — у розділі «Прогнози»).</>,
              ]}
            />
            <p>
              Стрілка біля показника порівнює його з таким самим попереднім періодом. «Сьогодні» порівнюється з учорашнім днем до тієї ж години, щоб
              незавершений день не виглядав як падіння.
            </p>
            <Tip>Повернення зараховується в день, коли товар повернули, а не в день продажу. Тому цифри минулих днів не змінюються заднім числом.</Tip>
          </Topic>

          {/* ---------- Forecasts ---------- */}
          <Topic
            id="forecasts"
            title="Прогнози: як Lavka рахує"
            icon={ChartSpline}
            lead="Прогноз — це ваш нинішній середній темп продажів, перенесений на місяць, квартал і рік."
            open={{ tab: 'forecasts', label: 'Відкрити прогнози' }}
            onNavigate={nav}
          >
            <div>
              <H>Виручка та прибуток</H>
              <Steps
                items={[
                  <>
                    Lavka бере продажі за останні {RUN_RATE_WINDOW_DAYS} днів. Якщо магазин працює менше — з першого продажу. Знижки, повернення й закупівельна
                    вартість уже враховані.
                  </>,
                  <>Рахує середнє за один день: суму ділить на кількість днів.</>,
                  <>Множить середнє на 30, 90 або 365 днів.</>,
                ]}
              />
            </div>
            <Formula>Прогноз = (виручка за період ÷ кількість днів) × днів у прогнозі</Formula>
            <Example>
              <div>За 30 днів виручка 60 000 ₴, валовий прибуток 21 000 ₴.</div>
              <div>У середньому за день: 2 000 ₴ виручки і 700 ₴ прибутку.</div>
              <div>
                На місяць: <B>60 000 ₴</B> виручки і <B>21 000 ₴</B> прибутку. На рік: <B>730 000 ₴</B> і <B>255 500 ₴</B>. Маржа 35%.
              </div>
            </Example>
            <Bullets
              items={[
                <>
                  <B>Чистий прибуток</B> = валовий прибуток мінус комісія банку за оплату карткою. Відсоток задається в <B>Налаштуваннях</B>; якщо він 0, чистий
                  дорівнює валовому.
                </>,
                <>
                  <B>Діапазон «від – до»</B> під виручкою показує, наскільки сильно продажі коливаються день у день. Приблизно у 8 випадках із 10 результат
                  потрапить у цей діапазон.
                </>,
                <>
                  <B>Надійність</B>: «Мало історії» — менше 21 дня або менше 10 днів із продажами; «Надійна база» — від 60 днів і від 30 днів із продажами.
                  Між ними — «Середня точність».
                </>,
              ]}
            />
            <Tip>Прогноз не знає про свята, розпродажі й нові колекції. Якщо попереду сезон, сприймайте цифри як нижню планку.</Tip>

            <div>
              <H>Коли закінчиться товар</H>
              <p>Для кожного розміру й кольору Lavka рахує темп продажів і запас у днях:</p>
            </div>
            <Formula>Темп = продано за {VELOCITY_WINDOW_DAYS} днів ÷ {VELOCITY_WINDOW_DAYS}</Formula>
            <Formula>Вистачить на = залишок ÷ темп</Formula>
            <Formula>Дозамовити = темп × 30 − залишок</Formula>
            <Example>
              <div>Кеди 42, чорні: на складі 4 пари, за 30 днів продали 12.</div>
              <div>Темп 0,4 пари на день → вистачить на 10 днів (менше {CRITICAL_RUNWAY_DAYS}, тож позиція критична) → дозамовити 8 пар, щоб вистачило на місяць.</div>
            </Example>
            <p>
              Позиція стає <B>критичною</B>, якщо вона закінчилась, якщо лишилось {LOW_VARIANT_QTY} шт. або менше, або якщо вона закінчиться за{' '}
              {CRITICAL_RUNWAY_DAYS} днів чи раніше. Коли магазин працює менше {VELOCITY_WINDOW_DAYS} днів, продажі діляться на реальну кількість днів, але не
              менше ніж на 7.
            </p>

            <div>
              <H>Неліквід</H>
              <p>
                Список товарів, які лежать на складі й не продавались за обраний період (місяць, квартал або рік), а також тих, що заробили найменше.
                <B> Заморожено</B> = залишок × закупівельна ціна — це гроші, які стоять на полиці. Такі товари варто пустити в розпродаж.
              </p>
            </div>
          </Topic>

          {/* ---------- Security ---------- */}
          <Topic
            id="security"
            title="Безпека й резервні копії"
            icon={ShieldCheck}
            lead="Як захистити доступ і не втратити дані."
            open={{ tab: 'settings', label: 'Відкрити налаштування' }}
            onNavigate={nav}
          >
            <Bullets
              items={[
                <>Пароль — від {PASSWORD_MIN} символів. Після {MAX_LOGIN_ATTEMPTS} помилок вхід блокується на {LOCKOUT_MS / 1000} секунд.</>,
                <>
                  <B>Автоблокування</B> (Налаштування → Безпека) закриває екран паролем після 5, 15 або 30 хвилин без дій.
                </>,
                <>
                  <B>Запам'ятати мене</B> — галочка на екрані входу. Наступні {REMEMBER_DAYS} днів програма відкривається без логіна й пароля; строк
                  подовжується з кожним запуском. Вмикайте лише на своєму комп'ютері. Вимкнути: кнопка <B>Вийти</B> або Налаштування → Безпека →{' '}
                  <B>Забути цей комп'ютер</B>. Кнопка «Заблокувати» й автоблокування все одно просять пароль.
                </>,
              ]}
            />
            <div>
              <H>Якщо забули пароль</H>
              <Steps
                items={[
                  <>На екрані входу натисніть <B>Забули пароль?</B></>,
                  <>Введіть ключ відновлення (XXXX-XXXX-XXXX-XXXX) або відповідь на секретне питання.</>,
                  <>Придумайте новий пароль.</>,
                  <>Збережіть <B>новий</B> ключ відновлення — старий після цього більше не діє.</>,
                ]}
              />
            </div>
            <div>
              <H>Резервна копія</H>
              <Bullets
                items={[
                  <>
                    <B>Налаштування → Резервні копії</B>: звичайна копія (.json) або зашифрована (.enc.json) з паролем від {BACKUP_PASSWORD_MIN} символів.
                  </>,
                  <>Пароль зашифрованої копії відновити неможливо — запишіть його.</>,
                  <>
                    <B>Відновити з файлу</B>: Lavka спершу перевіряє файл і показує, що в ньому, і лише після підтвердження замінює поточні дані.
                  </>,
                ]}
              />
            </div>
          </Topic>

          {/* ---------- FAQ ---------- */}
          <Topic id="faq" title="Поширені питання" icon={CircleHelp} lead="Короткі відповіді на часті запитання." onNavigate={nav}>
            <dl className="space-y-4">
              {[
                ['Чому на огляді нулі?', 'За обраний період немає продажів. Внесіть продажі в розділі «Продажі», оберіть «Весь час» або завантажте демо-дані в Налаштуваннях.'],
                ['Як оновити програму?', 'Lavka сама перевіряє оновлення під час запуску, кожні 30 хвилин і коли ви повертаєтеся у вікно — справа внизу з’явиться вікно «Доступне оновлення». Перевірити вручну: Налаштування → Програма → «Перевірити оновлення».'],
                ['Забув внести вчорашній продаж. Що робити?', 'Внесіть його зараз: у розділі «Продажі» оберіть «Інша дата» й вкажіть, коли він був. Він потрапить у звіти за той день.'],
                ['Звідки беруться продажі?', 'З розділу «Продажі»: кожен оформлений там чек одразу потрапляє в огляд, прогнози й історію клієнта. Демо-дані лише для знайомства з системою.'],
                ['Можна працювати на двох комп’ютерах?', 'Дані живуть у браузері одного комп’ютера. Щоб перенести їх, зробіть резервну копію на одному й відновіть її на іншому.'],
                ['Дані зникли після очищення браузера. Що робити?', 'Відновіть останню резервну копію: Налаштування → Резервні копії → Відновити з файлу.'],
                ['Чи можна змінити ціну без перерахунку старих продажів?', 'Так. У кожному чеку збережено ціну й собівартість на момент продажу, тож нова ціна впливає лише на майбутні продажі.'],
              ].map(([q, a]) => (
                <div key={q} className="rounded-xl border border-brand-accent/20 px-4 py-3">
                  <dt className="font-semibold text-brand-text">{q}</dt>
                  <dd className="mt-1 text-sm text-brand-text/75">{a}</dd>
                </div>
              ))}
            </dl>
          </Topic>
        </div>
      </div>
    </div>
  );
};

export default InstructionsPage;
