/**
 * Where an entry comes from, and how far that carries.
 *
 * Every point names the page it rests on. This turns those addresses into
 * something a reader can weigh: who published each page (an "outlet"), what
 * kind of place that is, how many separate outlets an entry draws on, and
 * which points more than one of them says.
 *
 * It counts and names; it does not judge. Two pages on one outlet's sites are
 * one voice, so they count once. Nothing here opens a page or knows whether
 * it says what the point claims: that is what review is for.
 */

/** What kind of place published a page, in the words a reader is shown. */
export const OUTLET_KINDS = {
  news: 'News organisation',
  official: 'Government or international body',
  reference: 'Reference work, museum or archive',
  research: 'University or research institute',
  group: 'Non-profit or campaign group',
  company: 'A company’s own pages',
  wiki: 'Encyclopedia anyone can edit',
  other: 'Website',
} as const;
export type OutletKind = keyof typeof OUTLET_KINDS;

/** Whoever published a page. Its sites all share one `id`, so they count as one voice. */
export interface Outlet {
  id: string;
  name: string;
  kind: OutletKind;
}

/**
 * The outlets known by name: `[name, kind, ...sites]`. A site stands for
 * itself and everything under it, so `un.org` covers `news.un.org`; where two
 * entries fit, the longer site wins, so `history.state.gov` is not `state.gov`.
 *
 * An address that fits none still counts as an outlet, under its site's name.
 * Add an outlet here when content starts citing it; nothing breaks without it.
 */
const KNOWN: readonly (readonly [string, OutletKind, ...string[]])[] = [
  // News organisations.
  ['ABC News', 'news', 'abcnews.go.com', 'abcnews.com', 'goodmorningamerica.com'],
  ['ABC News (Australia)', 'news', 'abc.net.au'],
  ['AFP', 'news', 'afp.com'],
  ['Al Arabiya', 'news', 'alarabiya.net'],
  ['Al Jazeera', 'news', 'aljazeera.com'],
  ['Al-Monitor', 'news', 'al-monitor.com'],
  ['Android Central', 'news', 'androidcentral.com'],
  ['AP News', 'news', 'apnews.com'],
  ['Arab News', 'news', 'arabnews.com', 'arabnews.pk'],
  ['Ars Technica', 'news', 'arstechnica.com'],
  ['Axios', 'news', 'axios.com'],
  ['Barron’s', 'news', 'barrons.com'],
  ['BBC', 'news', 'bbc.com', 'bbc.co.uk'],
  ['Bloomberg', 'news', 'bloomberg.com', 'bloomberglaw.com'],
  ['Business Insider', 'news', 'businessinsider.com'],
  ['Carbon Brief', 'news', 'carbonbrief.org'],
  ['CBC', 'news', 'cbc.ca'],
  ['CBS News', 'news', 'cbsnews.com'],
  ['CNA', 'news', 'channelnewsasia.com'],
  ['CNBC', 'news', 'cnbc.com'],
  ['CNET', 'news', 'cnet.com'],
  ['CNN', 'news', 'cnn.com'],
  ['Computerworld', 'news', 'computerworld.com'],
  ['Cult of Mac', 'news', 'cultofmac.com'],
  ['Dawn', 'news', 'dawn.com'],
  ['Deutsche Welle', 'news', 'dw.com'],
  ['El País', 'news', 'elpais.com'],
  ['Engadget', 'news', 'engadget.com'],
  ['Euronews', 'news', 'euronews.com'],
  ['eWeek', 'news', 'eweek.com'],
  ['Financial Times', 'news', 'ft.com'],
  ['Forbes', 'news', 'forbes.com'],
  ['Fortune', 'news', 'fortune.com'],
  ['Fox News', 'news', 'foxnews.com', 'foxbusiness.com'],
  ['France 24', 'news', 'france24.com'],
  ['Geo News', 'news', 'geo.tv'],
  ['Gulf News', 'news', 'gulfnews.com'],
  ['Haaretz', 'news', 'haaretz.com'],
  ['Hindustan Times', 'news', 'hindustantimes.com'],
  ['International Business Times', 'news', 'ibtimes.com'],
  ['IPWatchdog', 'news', 'ipwatchdog.com'],
  ['Iran International', 'news', 'iranintl.com'],
  ['JAMnews', 'news', 'jam-news.net'],
  ['Kyodo News', 'news', 'kyodonews.net'],
  ['Le Monde', 'news', 'lemonde.fr'],
  ['Los Angeles Times', 'news', 'latimes.com'],
  ['Lviv Herald', 'news', 'lvivherald.com'],
  ['MacTech', 'news', 'mactech.com'],
  ['MarketWatch', 'news', 'marketwatch.com'],
  ['Meduza', 'news', 'meduza.io'],
  ['Middle East Eye', 'news', 'middleeasteye.net'],
  ['Military.com', 'news', 'military.com'],
  ['Mobile World Live', 'news', 'mobileworldlive.com'],
  ['MPR News', 'news', 'mprnews.org'],
  ['National Geographic', 'news', 'nationalgeographic.com'],
  ['NBC Los Angeles', 'news', 'nbclosangeles.com'],
  ['NBC News', 'news', 'nbcnews.com'],
  ['NDTV', 'news', 'ndtv.com'],
  ['News On AIR (All India Radio)', 'news', 'newsonair.gov.in'],
  ['Newsweek', 'news', 'newsweek.com'],
  ['Nieman Lab', 'news', 'niemanlab.org'],
  ['Nikkei Asia', 'news', 'asia.nikkei.com'],
  ['NPR', 'news', 'npr.org'],
  ['Outlook India', 'news', 'outlookindia.com'],
  ['PBS', 'news', 'pbs.org'],
  ['Politico', 'news', 'politico.com', 'politico.eu'],
  ['PPC Land', 'news', 'ppc.land'],
  ['PV Tech', 'news', 'pv-tech.org'],
  ['Radio Free Europe/Radio Liberty', 'news', 'rferl.org'],
  ['RCR Wireless News', 'news', 'rcrwireless.com'],
  ['Reuters', 'news', 'reuters.com'],
  ['RNZ', 'news', 'rnz.co.nz'],
  ['Scientific American', 'news', 'scientificamerican.com'],
  ['Search Engine Journal', 'news', 'searchenginejournal.com'],
  ['Search Engine Land', 'news', 'searchengineland.com'],
  ['Search Engine Roundtable', 'news', 'seroundtable.com'],
  ['Semafor', 'news', 'semafor.com'],
  ['Sky News', 'news', 'news.sky.com'],
  ['South China Morning Post', 'news', 'scmp.com'],
  ['Der Spiegel', 'news', 'spiegel.de'],
  ['TechCrunch', 'news', 'techcrunch.com'],
  ['The Atlantic', 'news', 'theatlantic.com'],
  ['The Boston Globe', 'news', 'bostonglobe.com'],
  ['The Brussels Times', 'news', 'brusselstimes.com'],
  ['The Economist', 'news', 'economist.com'],
  ['The Guardian', 'news', 'theguardian.com'],
  ['The Hindu', 'news', 'thehindu.com'],
  ['The Independent', 'news', 'independent.co.uk'],
  ['The Indian Express', 'news', 'indianexpress.com'],
  ['The Information', 'news', 'theinformation.com'],
  ['The Irish Times', 'news', 'irishtimes.com'],
  ['The Japan Times', 'news', 'japantimes.co.jp'],
  ['The Jerusalem Post', 'news', 'jpost.com'],
  ['The Kyiv Independent', 'news', 'kyivindependent.com'],
  ['The Moscow Times', 'news', 'themoscowtimes.com'],
  ['The National (UAE)', 'news', 'thenationalnews.com'],
  ['The National Law Review', 'news', 'natlawreview.com'],
  ['The New York Times', 'news', 'nytimes.com'],
  ['The Next Web', 'news', 'thenextweb.com'],
  ['ThePrint', 'news', 'theprint.in'],
  ['The Star (Malaysia)', 'news', 'thestar.com.my'],
  ['The Straits Times', 'news', 'straitstimes.com'],
  ['The Sydney Morning Herald', 'news', 'smh.com.au'],
  ['The Telegraph', 'news', 'telegraph.co.uk'],
  ['The Times', 'news', 'thetimes.com', 'thetimes.co.uk'],
  ['The Times of India', 'news', 'timesofindia.indiatimes.com'],
  ['The Times of Israel', 'news', 'timesofisrael.com'],
  ['The Tribune (India)', 'news', 'tribuneindia.com'],
  ['The Verge', 'news', 'theverge.com'],
  ['The Wall Street Journal', 'news', 'wsj.com'],
  ['The Washington Post', 'news', 'washingtonpost.com'],
  ['Time', 'news', 'time.com'],
  ['UPI', 'news', 'upi.com'],
  ['USA Today', 'news', 'usatoday.com'],
  ['Voice of America', 'news', 'voanews.com'],
  ['Vox', 'news', 'vox.com'],
  ['WBUR', 'news', 'wbur.org'],
  ['Windows Central', 'news', 'windowscentral.com'],
  ['Wired', 'news', 'wired.com'],
  ['World Oil', 'news', 'worldoil.com'],
  ['WTOP News', 'news', 'wtop.com'],
  ['Yale Environment 360', 'news', 'e360.yale.edu'],
  ['Yahoo News', 'news', 'yahoo.com'],
  ['Yonhap', 'news', 'yna.co.kr'],
  ['ZDNET', 'news', 'zdnet.com'],
  ['9to5Mac', 'news', '9to5mac.com'],

  // Governments and international bodies.
  ['Bank of England', 'official', 'bankofengland.co.uk'],
  ['Council of the European Union', 'official', 'consilium.europa.eu'],
  ['Data Protection Commission (Ireland)', 'official', 'dataprotection.ie'],
  ['European Central Bank', 'official', 'ecb.europa.eu'],
  ['European Commission', 'official', 'ec.europa.eu'],
  ['European Data Protection Board', 'official', 'edpb.europa.eu'],
  ['European Parliament', 'official', 'europarl.europa.eu'],
  ['European Union', 'official', 'europa.eu'],
  ['IAEA', 'official', 'iaea.org'],
  ['International Court of Justice', 'official', 'icj-cij.org'],
  ['International Criminal Court', 'official', 'icc-cpi.int'],
  ['International Energy Agency', 'official', 'iea.org'],
  ['International Monetary Fund', 'official', 'imf.org'],
  ['IRENA', 'official', 'irena.org'],
  ['NASA', 'official', 'nasa.gov'],
  ['NATO', 'official', 'nato.int'],
  ['OECD', 'official', 'oecd.org'],
  ['OPEC', 'official', 'opec.org'],
  ['Parliament of Australia', 'official', 'aph.gov.au'],
  ['The White House', 'official', 'whitehouse.gov'],
  ['UK Government', 'official', 'gov.uk'],
  ['UN Climate Change', 'official', 'unfccc.int'],
  ['UN Refugee Agency', 'official', 'unhcr.org'],
  ['United Nations', 'official', 'un.org'],
  ['US Army', 'official', 'army.mil'],
  ['US Bureau of Industry and Security', 'official', 'bis.gov', 'bis.doc.gov'],
  ['US Central Command', 'official', 'centcom.mil'],
  ['US Congress', 'official', 'congress.gov'],
  ['US Department of Commerce', 'official', 'commerce.gov'],
  ['US Department of Defense', 'official', 'defense.gov'],
  ['US Department of Energy', 'official', 'energy.gov'],
  ['US Department of Justice', 'official', 'justice.gov'],
  ['US Energy Information Administration', 'official', 'eia.gov'],
  ['US Federal Reserve', 'official', 'federalreserve.gov'],
  ['US Federal Trade Commission', 'official', 'ftc.gov'],
  ['US Navy', 'official', 'navy.mil'],
  ['US Securities and Exchange Commission', 'official', 'sec.gov'],
  ['US State Department', 'official', 'state.gov'],
  ['US Supreme Court', 'official', 'supremecourt.gov'],
  ['US Treasury', 'official', 'treasury.gov'],
  ['World Bank', 'official', 'worldbank.org'],
  ['World Health Organization', 'official', 'who.int'],
  ['World Trade Organization', 'official', 'wto.org'],

  // Reference works, museums and archives.
  ['1914-1918-online (International Encyclopedia of the First World War)', 'reference', '1914-1918-online.net'],
  ['American Presidency Project', 'reference', 'presidency.ucsb.edu'],
  ['Anne Frank House', 'reference', 'annefrank.org'],
  ['Auschwitz-Birkenau State Museum', 'reference', 'auschwitz.org'],
  ['Australian War Memorial', 'reference', 'awm.gov.au'],
  ['Britannica', 'reference', 'britannica.com'],
  ['Columbia University Libraries', 'reference', 'library.columbia.edu'],
  ['Computer History Museum', 'reference', 'computerhistory.org'],
  ['EBSCO Research Starters', 'reference', 'ebsco.com'],
  ['History.com', 'reference', 'history.com'],
  ['HistoryLink', 'reference', 'historylink.org'],
  ['Imperial War Museums', 'reference', 'iwm.org.uk'],
  ['Jewish Virtual Library', 'reference', 'jewishvirtuallibrary.org'],
  ['Library of Congress', 'reference', 'loc.gov'],
  ['National Army Museum', 'reference', 'nam.ac.uk'],
  ['National Security Archive', 'reference', 'nsarchive.gwu.edu', 'nsarchive2.gwu.edu'],
  ['National WWI Museum and Memorial', 'reference', 'theworldwar.org'],
  ['NZHistory (New Zealand Ministry for Culture and Heritage)', 'reference', 'nzhistory.govt.nz'],
  ['Office of the Historian, US State Department', 'reference', 'history.state.gov'],
  ['PA-X Peace Agreements Database', 'reference', 'peaceagreements.org'],
  ['Smithsonian', 'reference', 'si.edu', 'smithsonianmag.com'],
  ['The Avalon Project (Yale Law School)', 'reference', 'avalon.law.yale.edu'],
  ['The National Archives (UK)', 'reference', 'nationalarchives.gov.uk'],
  ['The National WWII Museum', 'reference', 'nationalww2museum.org'],
  ['University of Minnesota Human Rights Library', 'reference', 'hrlibrary.umn.edu'],
  ['US Holocaust Memorial Museum', 'reference', 'ushmm.org'],
  ['US National Archives', 'reference', 'archives.gov'],
  ['Verdun Memorial', 'reference', 'memorial-verdun.fr'],
  ['World History Encyclopedia', 'reference', 'worldhistory.org'],

  // Universities, research institutes and think tanks.
  ['Arms Control Association', 'research', 'armscontrol.org'],
  ['arXiv', 'research', 'arxiv.org'],
  ['Atlantic Council', 'research', 'atlanticcouncil.org'],
  ['Berkman Klein Center (Harvard)', 'research', 'cyber.harvard.edu'],
  ['Brookings', 'research', 'brookings.edu'],
  ['Bulletin of the Atomic Scientists', 'research', 'thebulletin.org'],
  ['Carnegie Endowment', 'research', 'carnegieendowment.org'],
  ['Center on Global Energy Policy (Columbia)', 'research', 'energypolicy.columbia.edu'],
  ['Chatham House', 'research', 'chathamhouse.org'],
  ['Council on Foreign Relations', 'research', 'cfr.org'],
  ['CSIS', 'research', 'csis.org'],
  ['Institute for the Study of War', 'research', 'understandingwar.org'],
  ['International Crisis Group', 'research', 'crisisgroup.org'],
  ['Marquette University', 'research', 'marquette.edu'],
  ['Miller Center (University of Virginia)', 'research', 'millercenter.org'],
  ['Origins (Ohio State University)', 'research', 'origins.osu.edu'],
  ['Pew Research Center', 'research', 'pewresearch.org'],
  ['RAND', 'research', 'rand.org'],
  ['Security Council Report', 'research', 'securitycouncilreport.org'],
  ['SIPRI', 'research', 'sipri.org'],
  ['Tax Foundation', 'research', 'taxfoundation.org'],
  ['The Open University', 'research', 'open.edu'],
  ['US Institute of Peace', 'research', 'usip.org'],

  // Non-profits and campaign groups.
  ['Amnesty International', 'group', 'amnesty.org'],
  ['Human Rights Watch', 'group', 'hrw.org'],
  ['RAF Benevolent Fund', 'group', 'rafbf.org'],

  // Companies speaking for themselves, and the wires that carry their announcements.
  ['Amazon', 'company', 'aboutamazon.com'],
  ['Anthropic', 'company', 'anthropic.com'],
  ['Apple', 'company', 'apple.com'],
  ['Business Wire (press releases)', 'company', 'businesswire.com'],
  ['GlobeNewswire (press releases)', 'company', 'globenewswire.com'],
  ['Google', 'company', 'google', 'abc.xyz', 'googleblog.com', 'deepmind.com'],
  ['Meta', 'company', 'fb.com', 'atmeta.com', 'meta.com'],
  ['Microsoft', 'company', 'microsoft.com', 'windows.com'],
  ['Nvidia', 'company', 'nvidia.com'],
  ['OpenAI', 'company', 'openai.com'],
  ['PR Newswire (press releases)', 'company', 'prnewswire.com'],
  ['Tesla', 'company', 'tesla.com'],
  ['Yahoo', 'company', 'yahooinc.com'],

  ['Wikipedia', 'wiki', 'wikipedia.org'],

  // Named, though of no kind above.
  ['Gibson Dunn', 'other', 'gibsondunn.com'],
  ['Lewis Silkin', 'other', 'lewissilkin.com'],
  ['Renaissance Capital', 'other', 'renaissancecapital.com'],
  ['Steptoe', 'other', 'steptoe.com'],
  ['Warfare History Network', 'other', 'warfarehistorynetwork.com'],
];

const BY_SITE = new Map<string, Outlet>();
for (const [name, kind, ...sites] of KNOWN) {
  // The first site names the outlet, whichever of its sites a page is on.
  const outlet = { id: sites[0], name, kind };
  for (const site of sites) BY_SITE.set(site, outlet);
}

/**
 * `https://www.reuters.com/world/…` → `reuters.com`. Null for anything but a
 * web address. Read by hand: not every phone's JavaScript has a whole `URL`.
 */
export function siteOf(url: string): string | null {
  const match = /^https?:\/\/(?:[^/?#@]*@)?([^/:?#]+)/i.exec(url.trim());
  if (!match) return null;
  const site = match[1].toLowerCase().replace(/^(?:www|m|amp)\./, '').replace(/\.$/, '');
  return site.includes('.') ? site : null;
}

/** What an address alone says about a site nobody has named. */
function kindOfSite(site: string): OutletKind {
  if (/(?:^|\.)(?:gov|mil|int)$|\.(?:gov|gouv|gob|go|mil)\.[a-z]{2}$|(?:^|\.)europa\.eu$/.test(site)) {
    return 'official';
  }
  if (/\.edu$|\.(?:ac|edu)\.[a-z]{2}$/.test(site)) return 'research';
  return 'other';
}

/** Who published the page at an address. Null when it is not a web address at all. */
export function outletOf(url: string): Outlet | null {
  const site = siteOf(url);
  if (!site) return null;
  // From the whole site down to its last part, so the longest known site wins.
  for (let rest = site; ; rest = rest.slice(rest.indexOf('.') + 1)) {
    const known = BY_SITE.get(rest);
    if (known) return known;
    if (!rest.includes('.')) break;
  }
  return { id: site, name: site, kind: kindOfSite(site) };
}

/** As much of a point as says where it comes from. */
export interface SourcedPoint {
  sourceUrl: string | null;
  /** More pages that say the same. */
  otherSourceUrls?: readonly string[];
}

/** One page a point cites, and who published it. */
export interface Citation {
  url: string;
  outlet: Outlet;
}

/** Every page a point cites, the one it rests on first. An address cited twice is listed once. */
export function citationsOf(point: SourcedPoint): Citation[] {
  const citations: Citation[] = [];
  for (const url of [point.sourceUrl, ...(point.otherSourceUrls ?? [])]) {
    if (!url || citations.some((citation) => citation.url === url)) continue;
    const outlet = outletOf(url);
    if (outlet) citations.push({ url, outlet });
  }
  return citations;
}

/** How many separate outlets say a point: 0 when it names no source. */
export function agreeingOutlets(point: SourcedPoint): number {
  return new Set(citationsOf(point).map((citation) => citation.outlet.id)).size;
}

/** An outlet as one entry leans on it. */
export interface CitedOutlet extends Outlet {
  /** The pages of it that the entry cites, in the order they come up. */
  pages: string[];
  /** How many of the entry's points cite it. */
  points: number;
}

/**
 * How widely an entry is sourced, as a step a meter can show.
 * 0: no source. 1: one outlet. 2: two or three. 3: four or more.
 */
export type SourcingStrength = 0 | 1 | 2 | 3;

export const strengthOf = (outlets: number): SourcingStrength =>
  outlets >= 4 ? 3 : outlets >= 2 ? 2 : outlets === 1 ? 1 : 0;

/** Where one entry comes from. */
export interface Sourcing {
  /** Every outlet the points cite: the one most points lean on first. */
  outlets: CitedOutlet[];
  /** Points in the entry. */
  points: number;
  /** Points that name a source. */
  sourced: number;
  /** Points that more than one outlet says. */
  agreed: number;
  strength: SourcingStrength;
  /** What a reader should know before leaning on the entry, in plain sentences. Often none. */
  cautions: string[];
}

export function sourcingOf(points: readonly SourcedPoint[]): Sourcing {
  const byId = new Map<string, CitedOutlet>();
  let sourced = 0;
  let agreed = 0;

  for (const point of points) {
    const citations = citationsOf(point);
    const voices = new Set(citations.map((citation) => citation.outlet.id));
    if (voices.size > 0) sourced++;
    if (voices.size > 1) agreed++;
    for (const { url, outlet } of citations) {
      const cited = byId.get(outlet.id) ?? { ...outlet, pages: [], points: 0 };
      if (!cited.pages.includes(url)) cited.pages.push(url);
      byId.set(outlet.id, cited);
    }
    for (const id of voices) byId.get(id)!.points++;
  }

  // A stable sort: outlets that as many points lean on stay in the order they came up.
  const outlets = [...byId.values()].sort((a, b) => b.points - a.points);
  const cautions: string[] = [];
  if (points.length > 0 && sourced === 0) {
    cautions.push('None of the points names a source.');
  } else if (sourced < points.length) {
    const bare = points.length - sourced;
    cautions.push(`${bare} of ${points.length} points ${bare === 1 ? 'names' : 'name'} no source.`);
  }
  if (outlets.length === 1) {
    cautions.push(
      outlets[0].kind === 'wiki'
        ? `Everything here comes from ${outlets[0].name}, which anyone can edit.`
        : outlets[0].kind === 'company'
          ? 'Everything here comes from one company’s own pages.'
          : 'Everything here comes from one outlet.',
    );
  } else if (outlets.length > 1 && outlets.every((outlet) => outlet.kind === 'company')) {
    cautions.push('Every outlet here is a company speaking for itself.');
  }

  return {
    outlets,
    points: points.length,
    sourced,
    agreed,
    strength: strengthOf(outlets.length),
    cautions,
  };
}

/** How many separate outlets an entry's points cite. */
export function outletCountOf(points: readonly SourcedPoint[]): number {
  const voices = new Set<string>();
  for (const point of points) {
    for (const citation of citationsOf(point)) voices.add(citation.outlet.id);
  }
  return voices.size;
}

/** `0` → `No sources`, `1` → `1 outlet`, `4` → `4 outlets` */
export function outletsLabel(count: number): string {
  if (count === 0) return 'No sources';
  return count === 1 ? '1 outlet' : `${count} outlets`;
}

/** An entry's sourcing in a sentence or two, as the website and the app both say it. */
export function sourcingSummary(sourcing: Pick<Sourcing, 'outlets' | 'points' | 'agreed'>): string {
  const count = sourcing.outlets.length;
  if (count === 0) return 'No sources are named.';
  const drawn = `Drawn from ${outletsLabel(count)}.`;
  if (sourcing.agreed === 0) return drawn;
  const said =
    sourcing.agreed === sourcing.points
      ? sourcing.points === 1
        ? 'More than one outlet says its point.'
        : 'More than one outlet says each point.'
      : `More than one outlet says ${sourcing.agreed} of its ${sourcing.points} points.`;
  return `${drawn} ${said}`;
}

/** How much of an entry leans on one outlet: `2`, `6` → `Behind 2 of 6 points` */
export function outletUse(points: number, of: number): string {
  if (points < of) return `Behind ${points} of ${of} points`;
  return of === 1 ? 'Behind its one point' : `Behind all ${of} points`;
}

/**
 * Who wrote an entry and who, if anybody, checked it against its sources: the
 * other half of how far to trust it. `writer` is for an entry on a personal
 * tree: the handle of whoever wrote it, null when that is not known, and left
 * out when it is the reader.
 */
export function checkedNote(
  provenance: 'demo' | 'ai_draft' | 'reviewed' | 'personal',
  writer?: string | null,
): string {
  switch (provenance) {
    case 'reviewed':
      return 'A person has checked each point against these pages.';
    case 'ai_draft':
      return 'Written by AI from these pages. No person has checked it against them yet.';
    case 'demo':
      return 'Demo data, written to try the product out. Not verified.';
    case 'personal':
      if (writer === undefined) return 'Written by you. Nobody else has reviewed it.';
      return writer ? `Written by @${writer}. Nobody has reviewed it.` : 'Nobody has reviewed it.';
  }
}

/** Said under a list of outlets, so the count is not taken for a count of pages. */
export const ONE_VOICE_NOTE = 'Pages from one publisher count as one outlet.';
