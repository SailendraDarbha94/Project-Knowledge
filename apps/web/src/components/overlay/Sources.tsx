import {
  ONE_VOICE_NOTE,
  OUTLET_KINDS,
  agreeingOutlets,
  checkedNote,
  citationsOf,
  outletUse,
  outletsLabel,
  sourcingOf,
  sourcingSummary,
  strengthOf,
  type NodeDetail,
  type Point,
  type SourcingStrength,
} from '@yggdrasil/shared';

/*
 * Where an entry comes from: who published the pages its points rest on, and
 * how many separate outlets that makes. The counting is in `@yggdrasil/shared`,
 * so the app says the same. Nothing here needs the browser, so a page drawn
 * on the server can use it too.
 */

/** Three bars, as many lit as the sourcing is wide. Says nothing to a screen reader: the words beside it do. */
function Bars({ strength }: { strength: SourcingStrength }) {
  return (
    <span className="source-meter__bars" data-strength={strength} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

/** How many outlets an entry draws on, small enough for a list or a heading. */
export function SourceMeter({ count }: { count: number }) {
  return (
    <span className="source-meter" title={count > 0 ? `Drawn from ${outletsLabel(count)}` : undefined}>
      <Bars strength={strengthOf(count)} />
      {outletsLabel(count)}
    </span>
  );
}

/** The pages one point cites, each under its outlet's name, and how many outlets that is when more than one. */
export function PointSources({ point }: { point: Point }) {
  const citations = citationsOf(point);
  if (citations.length === 0) return null;
  const agreeing = agreeingOutlets(point);
  return (
    <>
      {agreeing > 1 && (
        <>
          {' '}
          <span className="agree">{agreeing} outlets agree</span>
        </>
      )}
      {citations.map(({ url, outlet }) => (
        <span key={url}>
          {' '}
          <a className="source" href={url} target="_blank" rel="noopener noreferrer">
            {outlet.name}
            <span className="sr-only"> (source, opens in a new tab)</span>
          </a>
        </span>
      ))}
    </>
  );
}

/**
 * The sources of one entry: every outlet, what kind of place it is, how much
 * of the entry leans on it, and its pages.
 */
export function SourcesPanel({
  node,
  id,
  sharedBy,
}: {
  node: NodeDetail;
  /** Lets the count in the heading lead here. */
  id: string;
  /** On a personal tree: the handle of whoever wrote the entry, when that is not the reader. */
  sharedBy?: string | null;
}) {
  const sourcing = sourcingOf(node.points);
  return (
    <section className="panel panel--sources" id={id} tabIndex={-1}>
      <h2>
        Sources <span>{sourcing.outlets.length}</span>
      </h2>
      <p className="sources__summary">
        <Bars strength={sourcing.strength} />
        {sourcingSummary(sourcing)}
      </p>
      {sourcing.cautions.map((caution) => (
        <p key={caution} className="sources__caution">
          {caution}
        </p>
      ))}
      <ul className="outlets">
        {sourcing.outlets.map((outlet) => (
          <li key={outlet.id}>
            <span className="outlet__name">{outlet.name}</span>
            <span className="outlet__kind">{OUTLET_KINDS[outlet.kind]}</span>
            <span className="outlet__use">
              {outletUse(outlet.points, sourcing.points)}
              {outlet.pages.map((url, index) => (
                <span key={url}>
                  {' · '}
                  <a className="source" href={url} target="_blank" rel="noopener noreferrer">
                    {outlet.pages.length === 1 ? 'page' : `page ${index + 1}`}
                    <span className="sr-only"> on {outlet.name} (opens in a new tab)</span>
                  </a>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <p className="sources__note">
        {checkedNote(node.provenance, sharedBy ?? undefined)}
        {sourcing.outlets.length > 0 && ` ${ONE_VOICE_NOTE}`}
      </p>
    </section>
  );
}
