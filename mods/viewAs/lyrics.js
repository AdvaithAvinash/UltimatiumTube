// The words of a song, worked out with no page and no network: which song a video is, the timed
// lines of an LRC file, the best of a list of answers and the line that is sung at a moment.

// Words a music video's title carries that are not the song's: (Official Video), [Lyrics], HD and so on.
const NOISE = /\s*[([{\u3010][^)\]}\u3011]*\b(official|video|audio|lyrics?|lyric video|visuali[sz]er|music video|mv|m\/v|hd|hq|4k|remaster(ed)?|live|explicit|clean|color coded|letra|with lyrics)\b[^)\]}\u3011]*[)\]}\u3011]/gi;
const FEATURING = /\s*[([]?\s*\b(ft|feat|featuring)\b\.?\s[^)\]]*[)\]]?/gi;
const SPLIT = /\s+[-\u2013\u2014|~]\s+|\s*[\u2013\u2014]\s*/;

const tidy = (text) => String(text || '')
    .replace(NOISE, '')
    .replace(/\s*\|.*$/, '')
    .replace(/["\u201c\u201d]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const tidyArtist = (text) => tidy(String(text || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s*official$/i, ''))
    .replace(FEATURING, '')
    .trim();

const tidyTrack = (text) => tidy(text).replace(FEATURING, '').trim();

// From what the player says of a video: { artist, track, duration }, or null when it says nothing.
// A "Topic" channel is the artist and the title the song; otherwise "Artist - Song" in the title
// comes first, and the channel's name stands for the artist when the title has no dash.
const songOf = (details) => {
    if (!details || !details.title) return null;

    const title = String(details.title);
    const author = String(details.author || '');
    const duration = Number(details.lengthSeconds) || 0;

    if (/\s-\s*topic$/i.test(author)) {
        return { artist: tidyArtist(author), track: tidyTrack(title), duration };
    }

    const parts = tidy(title).split(SPLIT).filter(Boolean);
    if (parts.length >= 2) {
        return { artist: tidyArtist(parts[0]), track: tidyTrack(parts.slice(1).join(' ')), duration };
    }

    return { artist: tidyArtist(author), track: tidyTrack(title), duration };
};

// "[01:23.45] words" lines, a line may carry more than one time; tags such as [ar: ...] are left out.
// Answers [{ at: seconds, text }] in order of time, or [] when the text has no timed line.
const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
// Word-by-word times, <00:12.34>, which the line's own time already covers.
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

const parseLrc = (text) => String(text || '').split(/\r?\n/)
    .map((line) => {
        const times = [];
        const words = line.replace(STAMP, (stamp, minutes, seconds) => {
            times.push(Number(minutes) * 60 + Number(seconds.replace(':', '.')));
            return '';
        }).replace(WORD_STAMP, '').replace(/\s+/g, ' ').trim();
        return times.map((at) => ({ at, text: words }));
    })
    .reduce((all, some) => all.concat(some), [])
    .sort((a, b) => a.at - b.at);

// The line sung at `time`: the last one that has started, or -1 before the first.
const lineAt = (lines, time) => {
    const search = (low, high, found) => {
        if (low > high) return found;
        const middle = (low + high) >> 1;
        return lines[middle].at <= time ? search(middle + 1, high, middle) : search(low, middle - 1, found);
    };
    return search(0, lines.length - 1, -1);
};

// Spaces and ASCII punctuation fold to one space; letters of any script are kept.
const plain = (text) => String(text || '').toLowerCase().replace(/[\s!-/:-@[-`{-~]+/g, ' ').trim();

// The best of LRCLIB's answers for a song: words that exist, near the video's length, timed if any
// is. A music video runs longer than the song, so up to half a minute either way is taken.
const pickAnswer = (answers, song) => {
    if (!Array.isArray(answers)) return null;

    const near = (answer) => !song.duration || !answer.duration || Math.abs(answer.duration - song.duration) <= 30;
    const named = (answer) => {
        const track = plain(song.track);
        const theirs = plain(answer.trackName);
        return !track || !theirs || theirs.indexOf(track) !== -1 || track.indexOf(theirs) !== -1;
    };
    const score = (answer) => (answer.syncedLyrics ? 4 : 0) + (named(answer) ? 2 : 0)
        + (song.duration && answer.duration ? 1 - Math.min(1, Math.abs(answer.duration - song.duration) / 30) : 0);

    const usable = answers.filter((answer) => answer && !answer.instrumental
        && (answer.syncedLyrics || answer.plainLyrics) && near(answer));

    return usable.sort((a, b) => score(b) - score(a))[0] || null;
};

// What LRCLIB answered, as the screen wants it: { synced: [{ at, text }], text }.
const wordsOf = (answer) => {
    if (!answer) return null;

    const synced = parseLrc(answer.syncedLyrics);
    const text = String(answer.plainLyrics || synced.map((line) => line.text).join('\n')).trim();
    if (!synced.length && !text) return null;

    return { synced, text };
};

export { songOf, parseLrc, lineAt, pickAnswer, wordsOf, tidyTrack, tidyArtist };
