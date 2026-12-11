# Game Shows: Christmas Party 2026

## Start it

Double-click **`Start Game Shows.command`**. The dashboard opens in your browser
at `http://localhost:8765`. Keep the Terminal window open while you play, and
close it to stop.

Don't open the HTML files by double-clicking them. The songs in `audio/` and
YouTube links only work through the launcher.

## Add songs

Drop songs into `audio/<Category>/`, one folder per category, for example
`audio/Love Ballads/` or `audio/OPM/` (see `audio/README.md`). The Singing Bee
and Guess the Title pick them up automatically. The title, artist, year and
album cover come from the song's tags. Click **⚙ Songs & Settings** to switch
a category off.

### The Singing Bee

Three rounds, like the TV show, then a bonus final:

| Round | Players continue | Points |
|---|---|---|
| 1 · Easy | the last word | 100 |
| 2 · Medium | 2–3 words | 300 |
| 3 · Hard | 4–8 words | 500 |
| 🏆 Final | the whole next line, 5–12 words | 1000 |

The final is one song per team, whatever **Turns per team** says. Turn it off
in ⚙ (**🏆 Final round**) to end the game after round 3. To prepare songs for
it, use **Round 4 · FINAL** in the 🎛 Setlist.

**🔁 Steal (on in ⚙).** After the freeze, before the reveal, press
**🔁 Steal** (or **T**) and another team sings it too. With more than two teams
you pick which team. After the reveal, judge: **1** = the team whose turn it
is got it (full points), **3** = the stealing team got it (half the points),
**2** = nobody.

**Songs from the audio folder (live freeze).** The wheel spins over your
categories. While you have only one category, it spins over 8 artists from it.
The song starts at a random spot with the real singer:

1. When the singer finishes a line, press **F** or **Space**. The music stops
   and the screen shows how many words to sing.
2. Use **← / →** to skip 10 s or **J** to jump to another part of the song.
   If you froze too early, press **C** to resume.
3. **R** plays the next few seconds of the real song (Easy 3.5 s, Medium 5 s,
   Hard 8 s). **M** plays 5 s more. **P** replays the line.
4. **1** marks it correct, **2** wrong (**T** before the reveal: steal).

**Prepared songs (optional, 🎛 Setlist).** These have a fixed stop point and
the lyrics on screen with a bouncing ball. A round plays its prepared songs
first, then audio-folder songs.

1. Click **🎵 Add from song library** and tick the songs you want.
   Shift-click ticks every song between two clicks, and **☑ Tick all** ticks
   a whole category. Choose the round under **Add to**, then press **＋ Add**.
   You can also add a YouTube link instead.

   With **✨ Chorus for every song** on (the switch above the round lists,
   on by default), each song is set on a line of its chorus by itself:
   Start, Freeze, Reveal end and the words, with as many hidden words as the
   round needs. This covers songs you add and songs already in the setlist
   that have no stop point yet. Songs you set by hand are never changed.
   Songs without lyrics yet go to the front of the lyrics line and are set
   automatically when their lyrics are made, about a minute each. That
   happens while the setlist is open. Otherwise it catches up the next time
   you open the setlist or the game, as long as the launcher kept running.
   The steps below are only needed to change a song or set one by hand.
2. Check each song's **Round**. A song from the audio folder takes its
   category from its folder, so the wheel spins over the same categories as
   your folders. When all prepared songs of a round are from one folder, it
   spins over their artists. Choose a **Category** only for YouTube links and
   uploads.
3. Press **Play**. Press **S** where the singer starts the stanza and **F**
   exactly where the singer should stop. Optionally press **E** after the
   missing words, so the reveal stops there.

   Easier, for songs with lyrics: the lyrics show beside the player and
   follow the song as it plays. Click a word to play from there or to put
   Start, Freeze or Reveal end at that word. The chorus is marked
   **✨ Highlight**: **▶ Highlight** plays it, and **✨ Use the chorus** sets
   all three cues on a chorus line that fits the round. Press it again for
   another line.
4. Type the lyrics: what the singer sings before the stop, and the words the
   players must continue.
5. Press **▶ Test: Start → Freeze** to check that it stops in the right place.

**Before the party: 🔎 Check the stops (⚙ Settings).** For songs with
lyrics, the game stops the singer by itself. Open the checker, pick a song and
listen to each stop it can use: **▶** (or **Space**) plays up to the stop,
exactly as the players will hear it, and **🎵** (or **A**) plays the answer.
If you hear the start of the hidden words, or it's a strange spot, mark it
**✗** (**B**): the game never uses it. Stops marked **✓** (**G**) are used
first. **🚫 Don't use the lyrics** makes the game play that song with you
pressing FREEZE. The tabs show the stops for each round. With ✨ Chorus for
every song on, only the chorus stops are listed (**Show every line** shows the
rest). Your marks are kept in this browser.

**Whisper misheard a word?** Click it, in the checker or in the 🎛 Setlist's
lyrics (**✏ Fix this word**), type it as it's sung and press Enter. Typing
several words splits the word's time between them. **🗑 Delete** removes it.
The fix is saved in the song's lyrics file, so the game and Guess the Title use
it too. **↩ Undo my fixes** goes back to Whisper's lyrics, and Make Lyrics never
redoes a song you fixed.

**How much of the song plays first.** Songs with lyrics start 4 lines
before the stop by default, karaoke style. The lyric box shows every line from
where the music starts down to the blank, one row per line, and the bouncing
ball runs along them (🎶 Sing along...). The lines stay on screen through the
stop and the reveal. Change it
in ⚙ under **Lines the singer sings first** (1 = start at the song's own
START). It never reaches back across an instrumental break or more than about
25 s. A START you set earlier than that in the setlist wins: the song starts
there, and every word from your START shows. **🔁 Replay** skips the extra
lines: it plays from your START, or from the line before the stop.

**Players still hear the hidden word?** In ⚙, **Stop the singer earlier**
(**+**, in 0.1 s steps) stops songs with lyrics that much sooner. The reveal
starts from there, so nothing is skipped. Marking the few bad stops ✗ in the
checker is usually better than stopping every song earlier.

To move or remove several songs, tick them in the round lists. Shift-click
ticks every song in between, and the box next to a round ticks the whole
round. Then use **Move to**, **🗑 Remove**, or **✨ Use the chorus** to set
all the ticked songs on their chorus at once. For songs that already have a
stop point, it asks first whether to replace it. Use it again after moving
songs to another round, so the number of hidden words fits. **Clear all**
empties a round. Removing always asks first.

### Guess the Title

Every song in `audio/` plays automatically: 10 songs per game, each a clip that
starts on **the chorus** (12–20 s, one of the times it comes round in the song).
The chorus is found in the song's lyrics, so songs without lyrics yet sit out
until **Make Lyrics.command** has made them. The welcome screen shows how many
songs are ready and how many are still waiting. The album cover slides out
when the title is revealed. In **⚙ Songs & Settings → Clip plays** you can
pick the chorus, a random spot (it avoids the parts where the title is sung)
or the beginning. Most choruses sing the title, so the chorus is easy with the
singer and a real test with **Minus one**.

In **🎛 Setlist**, the **✨ Chorus for every song** switch is the same setting:
setlist songs without a clip set by hand get the chorus by themselves. To put
songs you already set by hand on the chorus, tick them (the box next to
**Songs** ticks them all) and press **✨ Use the chorus**.

To choose a clip by hand, add the song in **🎛 Setlist**. Press **S** where the
clip should start (skip intros that give the title away) and optionally **E**
where it should end. Minus-one / karaoke versions make it harder. If the song
has lyrics, they show beside the player with a wavy red line wherever the
title is sung, so you can keep the clip away from those spots. Click a word to
start or end the clip there.

For a harder game, set **⚙ Songs & Settings → Play the songs** to **Minus one
(instrumental only)**. The players hear only the music, without the singer.
When you reveal the title, the singer comes back in at the same spot. Songs
that have an instrumental copy (see below) play first. Until every song has
one, the rest of the game plays with the singer, so each game still gets
different songs. The badge at the top says which way each song plays, and the
welcome screen shows how many copies are ready. **Minus one + melody** plays
the singer's tune on a flute instead, with no words.

Every game is a new random draw. Songs already played tonight go to the back
of the line, and a song that sits in two category folders counts once.

**🎤 Lyrics on screen** (⚙ Songs & Settings, or **L** / **🎤** during a song)
shows the line being sung with a bouncing ball, and the next line under it.
With it on, every clip starts on the chorus, whatever **Clip plays** says. The
title's words show as blanks (`?`) until the reveal, then fill in. It pairs
well with **Minus one**: the players read the words and hear the tune but not
the title. Whisper sometimes mishears the title, so a word of it can show up
now and then. Press **L** to hide the lyrics for that song.

### Pinoy Henyo

Each turn, a team sends a pair. The **Henyo** stands with their back to the
screen and asks questions. The **partner** and the audience see the word, and
the partner answers only **Oo**, **Hindi** or **Pwede**.

1. Add the teams, then **Start Game**.
2. Before each turn, pick a category. **🎲 Random** picks one category for the
   whole turn. **🔀 Halo-halo** takes every word from a different category and
   shows that category above it. When either one is selected, a row of
   categories shows under the grid. Untick the ones you want left out, for
   example everything except Bagay, Hayop and Pagkain. Random and Halo-halo
   both use these ticks, and they're remembered until you change them.
   **Tick all** puts every category back. To let a different team play now,
   click their name on the scoreboard.
   With **🎲 Random**, the turn opens with a slot machine: the reel spins
   through the ticked categories and stops on this turn's category. Press
   Space (or click it) to stop it early.
3. **▶ Start the turn** counts down 3-2-1 ("Henyo, tumalikod ka na!"), then
   the word appears and the clock runs.
4. Press **✓ HENYO!** (Enter) when they get it, or **⏭ Pass** (P) to skip.
   When time runs out, the word they missed is shown. On the turn summary you
   can click a word to switch it between ✓ and ✗ if you judged it wrong.

Each word guessed is 1 point. In **⚙ Settings** you can choose:
- **Words per turn:** as many as they can (the default), or one word per turn
  (classic). In classic, tied teams are ranked by who used less time.
- **Time per turn:** 2:00 by default.
- **Passes per turn:** 3 by default.
- **Turns per team:** 2 by default.

The words come from `pinoy-henyo-words.json`: 688 words in 7 categories
(Bagay, Hayop, Lugar, Pagkain, Tao, Pinoy Culture & Traditions, Republic
Acts). A word isn't shown twice in the same night, even if you restart the
game. When a category runs out, its list starts over. **⚙ Settings → Words
already shown → ↺ Reset** puts every word back.

To change the words, open **📝 Word List**. You can edit, add or delete
categories and words. Changes are saved in the browser. **⬇ Export** saves
the list as `pinoy-henyo-words.json`. Replace the file in this folder with
the export to make the change permanent or take it to another computer.
**↺ Restore from file** throws your browser changes away. To show a small gold
label above a word, write it first with a dash, like
`RA 9208 – Anti-Trafficking in Persons Act`.

## Minus-one / instrumental copies (optional)

The minus-one mode in Guess the Title needs an instrumental copy of each song.
The Mac makes them itself by taking the singer's voice out of your own songs
(python-audio-separator with the UVR-MDX-NET Inst HQ 3 model). Nothing is
uploaded or downloaded except the tools and the model.

The same run also saves how loud the singer is from moment to moment
(`<song>.vox.json`, about 20 KB). The Singing Bee uses it to stop the song
where the singer really pauses before the hidden word, so the players can't
hear the start of the answer. Songs that have lyrics are done first, so
running it for an hour or two already covers them.

It also makes a **minus one + melody** copy (`<song>.melody.m4a`): the music
with the singer's tune played on a soft flute, so players hear how the song
goes but no words (and no title). Pick it in Guess the Title under ⚙ **Play the
songs**. It needs the song's lyrics, which tell it where someone is really
singing, so make lyrics first. A song whose lyrics come later gets its melody
on the next run in a few seconds: the singer's pitch is saved in
`<song>.tune.json` (about 100 KB). It's made by automatic pitch
tracking, so listen to a few before the party.

- Double-click **`Make Minus-One.command`** and leave it running, for example
  overnight. Each song takes about 1½ minutes, so all 518 take about 13 hours.
  It skips songs that are already done, so you can close it and run it again
  later to pick up where it left off.
- Avoid running it at the same time as `Make Lyrics.command`, because both
  slow each other down.
- The first run sets up the tools in `.venv-separator/` (about 1 GB, one time).
- To do only some songs, run it from Terminal in this folder with part of a
  category or song name, for example `./"Make Minus-One.command" "Love Ballads"`.

The copies are saved in `minus-one/<Category>/` with the same names as the
songs in `audio/`, about 4 MB each (about 2 GB for every song). If you already
have a real minus-one track for a song, put it there as an `.m4a`, `.mp3` or
`.wav` file with the same name and it is used instead.

The vocal removal is very good but not perfect. You can sometimes hear a faint
echo of the singer, mostly in loud choruses.

To remove all of it, delete `.venv-separator/`, `models/separator/` and
`minus-one/`.

## Timed lyrics (optional)

The games can make timed lyrics by listening to your songs, the same way video
subtitles are made. It all runs on this Mac (whisper.cpp, nothing is uploaded),
takes about 1 minute per song, and saves the results in `lyrics/<Category>/`.

- **Every song:** double-click **`Make Lyrics.command`** and leave it running,
  for example overnight. It skips songs that already have lyrics, so you can
  close it and run it again later to pick up where it left off, or to do the
  songs you added since.
- **A few songs now:** click **⚙ Songs & Settings → Make lyrics**, or add songs
  through **🎛 Setlist → 🎵 Add from song library**. They are made in the
  background while the launcher is running, and the songs you picked go first.

What lyrics add:

- **Singing Bee:** the words show with the bouncing ball, and the singer stops
  by itself before the hidden words (1 / 2–3 / 4–8 / 5–12 depending on the round).
  Whisper tends to mark the start of sung words a little late, by about 0.2 s
  and sometimes nearly a second. Stopping right before that mark would let the
  players hear the start of the answer. So the song stops where the singer
  really pauses before the hidden word, found from the singer's loudness that
  **Make Minus-One** saves. For songs it hasn't done yet, the song stops
  0.5 s early, and only on lines with room for that. Stops in the setlist
  that were too close to the hidden word are moved earlier automatically.
  Stops you marked ✗ in **🔎 Check the stops** are never used, and stops you
  marked ✓ come first. Otherwise it picks a line from the chorus, the part everybody knows. With
  **✨ Chorus for every song** off in ⚙, it uses the chorus most of the time
  and other lines now and then. If no chorus line fits the round, or the
  song has no part that repeats, it uses any line.
  On reveal, the missing words show right away and the ball follows the singer
  through them. After that the song keeps playing until you press **S** /
  **⏹ Stop music** or mark the answer. Press **L** or **🎙 Stop it myself** to switch that song to
  live freeze. To turn lyrics off, untick **Use lyrics when a song has them**
  in ⚙.
- **Live freeze:** when you stop a song that has lyrics, Reveal shows the line
  you stopped in and the words that come next. The words players must sing are
  in green. Songs without lyrics yet show ♪ instead.
- **Setlist editor:** after you press **F** at the stop point, **📝 Fill in
  from the song's lyrics** types the lead line and the answer for you.
- **Guess the Title:** clips play the chorus, or a random spot that avoids the parts where the title is sung.

The lyrics are a machine transcription. They are mostly right, but words can be
misheard, especially in Tagalog songs or over loud backing. Judge answers by
ear: the reveal plays the real recording. You can correct the words of any
prepared song in the setlist editor.

## Host keys

| Game | Keys |
|---|---|
| Singing Bee | Space spin · F / Space freeze · ← → skip 10 s · J other part · C resume · P replay · R reveal · S / Space stop the music after the reveal · M play on · L stop it myself (songs with lyrics) · [ ] lyrics timing (ball ahead / behind the singer) · T steal · 1 correct (team whose turn it is) · 3 the stealing team got it · 2 wrong / nobody · N new song. In 🔎 Check the stops: Space play to the stop · A the answer · G good · B bad · ↑ ↓ other stop · Esc close |
| Guess the Title | Space / Enter play the song · 1–8 team buzzers · Space pause · C correct · X wrong · R reveal · M +10 s · H hint (setlist songs with one) · L lyrics on screen on / off · N / Enter next |
| Pinoy Henyo | Before a turn: 1–9 category · 0 random · M halo-halo · Space / Enter start · Space / Enter stop the slot machine early. During a turn: Enter / C Henyo · P pass · Space pause · H hide the word · E end the turn. After: Enter / N next team |

## Moving to another computer

In the setlist editor, **⬇ Export** saves `singing-bee-setlist.json` or
`guess-the-title-setlist.json`. Put that file in this folder on the other
computer (with the `audio/` folder) and it loads automatically the first time.
Songs that you uploaded in the browser instead of placing in `audio/` don't
carry over.

Copy the `lyrics/` and `minus-one/` folders too, so you don't have to make
them again. To
make new lyrics on the other Mac, run `brew install whisper-cpp ffmpeg` there
and copy the `models/` folder as well.
