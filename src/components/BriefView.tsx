import type { BriefContent, BriefExtra, BriefItem, Citation } from "@/lib/brief/types";
import { CATEGORY_LABELS, type Language } from "@/lib/types";
import { fmtDateTime, fmtTime, t } from "@/lib/i18n";

function Sources({ citations, lang, tz }: { citations: Citation[]; lang: Language; tz: string }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
      {citations.map((c) => (
        <li key={c.article_id}>
          <a href={c.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-ink" title={c.title}>
            {c.source_name}
          </a>{" "}
          <span>· {fmtTime(c.published_at, lang, tz)}</span>
          {c.paywall && <span> · {t("paywall", lang)}</span>}
        </li>
      ))}
    </ul>
  );
}

function Badges({ item, lang }: { item: BriefItem; lang: Language }) {
  return (
    <>
      {item.is_opinion && (
        <span className="ml-2 whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          {t("opinion", lang)}
        </span>
      )}
      {item.headline_only && (
        <span
          title={t("headlineOnlyHint", lang)}
          className="ml-2 whitespace-nowrap rounded border border-line px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase tracking-wide text-muted"
        >
          {t("headlineOnly", lang)}
        </span>
      )}
      {item.single_source && (
        <span className="ml-2 whitespace-nowrap rounded border border-line px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase tracking-wide text-muted">
          {t("singleSource", lang)}
        </span>
      )}
    </>
  );
}

function Item({ item, lang, tz }: { item: BriefItem; lang: Language; tz: string }) {
  return (
    <li className="py-3">
      <h3 className="font-semibold leading-snug">
        {item.headline}
        <Badges item={item} lang={lang} />
      </h3>
      <p className="mt-1 leading-relaxed">{item.what}</p>
      {item.why && (
        <p className="mt-1 leading-relaxed text-accent">
          <span className="font-medium">{t("whyItMatters", lang)}:</span> {item.why}
        </p>
      )}
      <Sources citations={item.citations} lang={lang} tz={tz} />
    </li>
  );
}

function Extra({ title, extra, lang, tz }: { title: string; extra: BriefExtra; lang: Language; tz: string }) {
  return (
    <section className="mt-6 rounded-xl border border-line p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
      <h3 className="mt-1 font-semibold">{extra.title}</h3>
      <p className="mt-1 leading-relaxed">{extra.text}</p>
      <Sources citations={extra.citations} lang={lang} tz={tz} />
    </section>
  );
}

export function BriefView({ content, tz = "Europe/Rome" }: { content: BriefContent; tz?: string }) {
  const lang = content.language;
  const isMorning = content.kind === "morning";
  const title = isMorning
    ? t(content.weekend ? "weekendRecap" : "morningBrief", lang)
    : content.topic
      ? `${t("topicBrief", lang)}: ${content.topic}`
      : `${t("onDemand", lang)} · ${t("lastHours", lang)} ${content.window_hours} ${t("hours", lang)}`;

  return (
    <article>
      <header className="mb-2">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-xs text-muted">
          {t("generatedAt", lang)} {fmtDateTime(content.generated_at, lang, tz)} · {t("basedOn", lang)}{" "}
          {content.stats.stories_considered} {t("storiesFrom", lang)}, {content.stats.articles_considered} {t("articles", lang)}
        </p>
      </header>

      {content.empty_reason && (
        <p className="my-6 rounded-lg bg-surface p-4 text-sm">
          {t(content.empty_reason === "no_stories" ? "empty" : "validationFailed", lang)}
        </p>
      )}

      {content.top.length > 0 && (
        <section className="mt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {t(isMorning ? "topStories" : "topStoriesCompact", lang)}
          </h2>
          <ol className="divide-y divide-line">
            {content.top.map((i) => <Item key={i.story_id} item={i} lang={lang} tz={tz} />)}
          </ol>
        </section>
      )}

      {isMorning && !content.weekend && (
        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{t("markets", lang)}</h2>
          <p className="mt-1 text-sm text-muted">{t("comingPhase2", lang)}</p>
        </section>
      )}

      {content.sections.map((s) => (
        <section key={s.category} className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{CATEGORY_LABELS[s.category][lang]}</h2>
          <ul className="divide-y divide-line">
            {s.items.map((i) => <Item key={i.story_id} item={i} lang={lang} tz={tz} />)}
          </ul>
        </section>
      ))}

      {isMorning && !content.weekend && (
        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{t("agenda", lang)}</h2>
          <p className="mt-1 text-sm text-muted">{t("agendaPhase2", lang)}</p>
        </section>
      )}

      {content.concept && <Extra title={t("concept", lang)} extra={content.concept} lang={lang} tz={tz} />}
      {content.talking_point && <Extra title={t("talkingPoint", lang)} extra={content.talking_point} lang={lang} tz={tz} />}
    </article>
  );
}
