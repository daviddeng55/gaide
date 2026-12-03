# Builds src/core/courses/watch-next.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2021/2021-04-20/netflix_titles.csv"
SONGS = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2021/2021-09-14/audio_features.csv"

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_titles.csv")
print(df.shape)
print(df["type"].value_counts())
print(df.isna().sum())
row = df[df["title"] == "Stranger Things"].iloc[0]
print(row["listed_in"])
print(row["description"])
df.isna().sum().to_csv("missing.csv")
'''
CLEAN = '''
import pandas as pd

df = pd.read_csv("raw_titles.csv")
df = df.fillna("")
df["genres"] = df["listed_in"].str.replace(" ", "").str.replace("&", "").str.replace(",", " ")
names = df["cast"] + "," + df["director"]
df["people"] = names.str.replace(" ", "").str.replace(",", " ")
print(df[["title", "genres", "people"]].head(3))
df.to_csv("clean_titles.csv", index=False)
'''
TINY = '''
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer

texts = ["a dragon guards the castle", "a detective solves the case", "the dragon and the detective"]
vec = TfidfVectorizer()
weights = vec.fit_transform(texts)
table = pd.DataFrame(weights.toarray(), columns=vec.get_feature_names_out(), index=["text 1", "text 2", "text 3"]).round(2)
print(table)
table.to_csv("tiny_weights.csv")
'''
ALIKE = '''
from sklearn.metrics.pairwise import cosine_similarity

alike = cosine_similarity(weights).round(2)
print(pd.DataFrame(alike, columns=table.index, index=table.index))
'''
RECOMMEND = '''
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

df = pd.read_csv("clean_titles.csv").fillna("")
text = df["description"]
weights = TfidfVectorizer(stop_words="english").fit_transform(text)
favourite = "Stranger Things"
i = df.index[df["title"] == favourite][0]
alike = cosine_similarity(weights[i], weights)[0]
top = alike.argsort()[::-1][1:6]
print(f"Like {favourite}:", list(df["title"].iloc[top]))
with open("picks.txt", "w") as f:
    f.write("\\n".join(df["title"].iloc[top]))
'''
JUDGE = '''
first = df["listed_in"].str.split(",").str[0]
hits = []
for j in range(0, len(df), 7):
    picks = cosine_similarity(weights[j], weights)[0].argsort()[::-1][1:6]
    hits.append((first.iloc[picks] == first.iloc[j]).mean())
print(f"Picks with the same first genre: {sum(hits) / len(hits) * 100:.1f}%")
random_picks = df.sample(frac=1, random_state=0)["listed_in"].str.split(",").str[0]
print(f"Random picks with the same first genre: {(random_picks.values == first.values).mean() * 100:.1f}%")
'''
CLASSIFY = '''
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score

df = pd.read_csv("clean_titles.csv").fillna("")
text = df["description"]
train_x, test_x, train_y, test_y = train_test_split(text, df["type"], test_size=0.25, random_state=42, stratify=df["type"])
vec = TfidfVectorizer(stop_words="english")
model = LogisticRegression(max_iter=1000)
model.fit(vec.fit_transform(train_x), train_y)
right = accuracy_score(test_y, model.predict(vec.transform(test_x))) * 100
print(f"Always say Movie: {(test_y == 'Movie').mean() * 100:.1f}% right")
print(f"From the words: {right:.1f}% right")
pd.Series({"type_accuracy": right}).to_csv("type_score.csv")
'''
SONG1 = f'''
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.neighbors import NearestNeighbors

df = pd.read_csv("{SONGS}")
sound = ["danceability", "energy", "loudness", "speechiness", "acousticness", "instrumentalness", "valence", "tempo"]
df = df.dropna(subset=sound).drop_duplicates(["performer", "song"]).reset_index(drop=True)
print(f"{{len(df)}} songs with their sound")
df.to_csv("clean_songs.csv", index=False)
'''
SONG2 = '''
scaled = StandardScaler().fit_transform(df[sound])
neighbours = NearestNeighbors(n_neighbors=6)
neighbours.fit(scaled)
favourite = "Blinding Lights"
i = df.index[df["song"] == favourite][0]
distance, found = neighbours.kneighbors(scaled[i:i + 1])
picks = df.iloc[found[0][1:]]
print(f"Sounds like {favourite}:", list(picks["song"] + " by " + picks["performer"]))
picks.to_csv("song_picks.csv", index=False)
'''

m1 = {"title": "Get the titles", "goal": "By the end of this part you will have clean_titles.csv: 7,787 Netflix films and shows, with their genres and the people in them as words a computer can match.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the Netflix titles...")
df = pd.read_csv(url)
df.to_csv("raw_titles.csv", index=False)
print(f"Saved {{len(df)}} titles to raw_titles.csv")
''',
      "Every film and show on Netflix in 2021, collected from Netflix's site and shared by the TidyTuesday project: the title, the genres (listed_in), the cast, the director and a short description."),
    R("Download the titles", "fetch_data.py", "Now the data is in your folder as raw_titles.csv.", ex("fetch"), "raw_titles.csv"),
    W("Look at the titles", "look.py", "Before you build, you look: films or shows, what is missing, and what one title holds.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`isna().sum()` counts the empty cells of each column. `df[df[\"title\"] == \"Stranger Things\"].iloc[0]` is the row of one title, and `row[\"listed_in\"]` one cell of it.",
      blanks=blank(LOOK, ('print(df.isna().sum())', 'print(df.___().sum())')),
      think="Which method marks each empty cell, so .sum() can count them?"),
    R("Look at the titles", "look.py", "Read the missing counts, then Stranger Things.", ex("look"), "missing.csv",
      guess=("A recommender needs to know who made each title. How many of the 7,787 have no director?", ["None", "About 2,400", "About 7,000"], 1, ex("look_guess", ""))),
    W("Make genres and people into words", "clean.py", "A computer matches words. \"Bryan Cranston\" is two words, and \"Bryan\" would match every other Bryan. Without the space, BryanCranston is one word that only matches him.",
      "Some lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "`fillna(\"\")` puts an empty text in every empty cell. Each `str.replace` takes out spaces and & and turns the commas between names into spaces, so each genre and each person becomes one word.",
      blanks=blank(CLEAN, ('df = df.fillna("")', 'df = df.___("")')),
      think="Which method puts a value, here an empty text, in every empty cell?"),
    R("Clean the titles", "clean.py", "Look at the genres and people columns: one word per genre and per person.", ex("clean"), "clean_titles.csv"),
]}

m2 = {"title": "Words that matter, and how alike two texts are", "goal": "By the end of this part you will know how TF-IDF weighs each word of a text, and how cosine similarity gives two texts a score from 0 (nothing alike) to 1 (the same).", "steps": [
    W("Weigh the words of three tiny texts", "words.py", "Not every word says as much. \"the\" is in every text and tells you nothing; \"dragon\" says a lot. TF-IDF gives each word of a text a weight: high for words that are rare elsewhere.",
      "Some lines in colour. The tab of words.py shows no white dot.", TINY,
      "`TfidfVectorizer` learns the words, then gives each text a row of weights, one per word. A word in many texts gets a lower weight. `toarray()` makes a normal table of them."),
    R("Weigh the words", "words.py", "Compare the weight of \"the\" with the weight of \"dragon\" in text 3.", ex("tiny"), "tiny_weights.csv",
      guess=("Text 3 is \"the dragon and the detective\". Which of its words gets the highest weight?", ["dragon", "the", "detective"], 1, ex("tiny_guess", "")),
      recall=("Why does TF-IDF give \"the\" a low weight?", ["It is short", "It is in almost every text, so it says nothing about any one of them", "It is at the start"], 1, "A word that is everywhere can't tell texts apart. Rare words can.")),
    C("Leave out the little words", "words.py", "Words like \"the\", \"and\" and \"a\" are in every text in English. scikit-learn has a list of them, stop words, to leave out.",
      "The vec line now says stop_words=\"english\". The tab shows no white dot.",
      "vec = TfidfVectorizer()", 'vec = TfidfVectorizer(stop_words="english")'),
    R("Weigh the words without the little ones", "words.py", "Which columns are gone?", ex("tiny2"), "tiny_weights.csv"),
    W("Measure how alike the texts are", "words.py", "Each text is now a row of weights. Cosine similarity compares two rows: 1 if they point the same way, 0 if they share no words.",
      "Some more lines in colour. The tab shows no white dot.", ALIKE,
      "`cosine_similarity(weights)` compares every text with every other, a table with one row and one column per text."),
    R("Measure the texts", "words.py", "Read the second table: which two texts are most alike?", ex("alike"), "tiny_weights.csv",
      guess=("Text 1 is about a dragon, text 2 about a detective, text 3 about both. Which pair do you think scores highest?", ["Text 1 and text 2", "Text 3 with text 1, and with text 2", "All pairs score the same"], 1, ex("alike_guess", ""))),
]}

m3 = {"title": "A first recommender: descriptions only", "goal": "By the end of this part you will have a recommender that finds the 5 titles whose descriptions are most like your favourite's, and a number that judges it against random picks.", "steps": [
    W("Find the titles most like your favourite", "recommend.py", "The same two ideas on 7,787 descriptions: weigh the words, then find the 5 titles whose weights are most alike.",
      "Some lines in colour, with words in place of the ___. The tab of recommend.py shows no white dot.", RECOMMEND,
      "`stop_words=\"english\"` leaves out words like \"the\" and \"and\". `weights[i]` is your favourite's row. `cosine_similarity(weights[i], weights)[0]` compares it with every title. `argsort()[::-1]` puts the most alike first; the first is the title itself, so `[1:6]` keeps the next 5.",
      blanks=blank(RECOMMEND, ('weights = TfidfVectorizer(stop_words="english").fit_transform(text)', 'weights = ___(stop_words="english").fit_transform(text)'), ('alike = cosine_similarity(weights[i], weights)[0]', 'alike = ___(weights[i], weights)[0]')),
      think="Which tool weighs the words? And which function gives a score from 0 to 1 for how alike two rows are?", search="cosine_similarity"),
    R("Get your first picks", "recommend.py", "Would you watch these after Stranger Things?", ex("rec1"), "picks.txt"),
    W("Judge the recommender", "recommend.py", "Your eyes judge one title. To judge them all, a rough check: how often does a pick share the title's first genre? Random picks give the number to beat.",
      "Some more lines in colour. The tab shows no white dot.", JUDGE,
      "`first` is each title's first genre. The loop takes every 7th title (1,113 of them, to keep it fast) and its 5 picks, and counts how many share its first genre. `df.sample(frac=1, random_state=0)` shuffles the titles: random picks for the baseline."),
    R("Judge the first recommender", "recommend.py", "Compare the two numbers.", ex("judge1"), "picks.txt",
      guess=("Random picks share the first genre about 1 time in 10. What about picks from descriptions?", ["About the same", "About 1 in 4", "Almost always"], 1, ex("judge1_guess", "")),
      recall=("Why judge a recommender against random picks?", ["Random picks are good", "A number means something only next to a baseline: here, what chance alone gives", "To make it faster"], 1, "Any recommender must beat picking at random. That is the baseline of recommenders.")),
]}

m4 = {"title": "Add the genres", "goal": "By the end of this part you will have given the recommender each title's genres, twice so they count more, and seen the picks and the score jump.", "steps": [
    C("Add the genres to the text", "recommend.py", "Descriptions are short and vary. Genres say what kind of title it is. Put them in twice, so they weigh more than the description's words.",
      "The text line now adds df[\"genres\"] twice. The tab shows no white dot.",
      'text = df["description"]', 'text = df["genres"] + " " + df["genres"] + " " + df["description"]'),
    R("Get picks with genres", "recommend.py", "Compare the picks and the score with the run before.", ex("rec2"), "picks.txt",
      guess=("With genres in the text, how often will a pick share the first genre?", ["About 25%, the same", "About 75%", "100%"], 1, ex("rec2_guess", ""))),
    C("Try Breaking Bad", "recommend.py", "Test it on a title people know well.",
      "The favourite line now says Breaking Bad. The tab shows no white dot.", 'favourite = "Stranger Things"', 'favourite = "Breaking Bad"'),
    R("Get picks for Breaking Bad", "recommend.py", "Would a fan of Breaking Bad watch these?", ex("rec3"), "picks.txt"),
]}

m5 = {"title": "Add the people", "goal": "By the end of this part you will have added the cast and director, seen the picks get better while the score goes down, and learned why a score is only a stand-in for what you want.", "steps": [
    C("Add the cast and director", "recommend.py", "Fans follow actors and makers. With the people in the text, titles that share them become alike.",
      "The text line now ends with df[\"people\"]. The tab shows no white dot.",
      'text = df["genres"] + " " + df["genres"] + " " + df["description"]', 'text = df["genres"] + " " + df["genres"] + " " + df["description"] + " " + df["people"]'),
    R("Get picks with people", "recommend.py", "Look at the picks first, then the score.", ex("rec4"), "picks.txt",
      guess=("With the cast and director added, what happens to the genre score and to the picks?", ["Both get better", "The score goes down a little, but the picks look better", "Both get worse"], 1, ex("rec4_guess", "")),
      recall=("The score went down, and the picks got better. What does that tell you?", ["The score is wrong to use", "A score only stands in for what you want; check the results with your own eyes too", "Always trust the score"], 1, "Sharing a first genre is a rough stand-in for 'a fan would like it'. When they disagree, look at the results.")),
    C("Try your own favourite", "recommend.py", "Now Naruto. Then put in any title you like, spelled as on Netflix.",
      "The favourite line now says Naruto. The tab shows no white dot.", 'favourite = "Breaking Bad"', 'favourite = "Naruto"'),
    R("Get picks for Naruto", "recommend.py", "Does it find Naruto's films?", ex("rec5"), "picks.txt"),
    C("Try The Office", "recommend.py", "One more you may know, before your own.",
      "The favourite line now says The Office (U.S.). The tab shows no white dot.", 'favourite = "Naruto"', 'favourite = "The Office (U.S.)"'),
    R("Get picks for The Office", "recommend.py", "Now change the favourite to your own and run it again.", ex("rec6"), "picks.txt"),
]}

m6 = {"title": "Do it again on new data: songs that sound alike", "goal": "By the end of this part you will have used the ideas of this course on songs, with less help: Billboard hits, matched by how they sound, not by words.", "steps": [
    W("Load the songs", "songs.py", "New data: the songs of the Billboard Hot 100, with how they sound, measured by Spotify: danceability, energy, tempo and more.",
      "Some lines in colour, with words in place of the ___. The tab of songs.py shows no white dot.", SONG1,
      "The songs come from the TidyTuesday project. Some have no sound measures: `dropna(subset=sound)` drops them. A song in twice is kept once.",
      blanks=blank(SONG1, ('df = df.dropna(subset=sound).drop_duplicates(["performer", "song"]).reset_index(drop=True)', 'df = df.___(subset=sound).___(["performer", "song"]).reset_index(drop=True)')),
      think="Which method drops rows with a gap? And which one keeps a row in twice only once?"),
    R("Load the songs", "songs.py", "How many songs have their sound?", ex("songs_load"), "clean_songs.csv"),
    W("Find songs that sound alike", "songs.py", "Sound is numbers, not words: so scale them, as for the Pokémon or the cars, then find the nearest songs.",
      "Some more lines in colour, with a word and a number in place of the ___. The tab shows no white dot.", SONG2,
      "`StandardScaler` puts every measure on the same scale: tempo in beats a minute would drown out the rest. `NearestNeighbors(n_neighbors=6)` finds the 6 nearest songs: the song itself, and 5 more. `kneighbors` gives their distances and their row numbers.",
      blanks=blank(SONG2, ('scaled = StandardScaler().fit_transform(df[sound])', 'scaled = ___().fit_transform(df[sound])'), ('neighbours = NearestNeighbors(n_neighbors=6)', 'neighbours = NearestNeighbors(n_neighbors=___)')),
      think="Which tool scales? And how many neighbours do you need, to get 5 songs and the song itself?"),
    R("Find the songs", "songs.py", "Would you put these on after Blinding Lights?", ex("songs"), "song_picks.csv",
      guess=("Matched by sound alone, will the picks be by the same artist?", ["Yes, all The Weeknd", "Mostly other artists, with a similar sound"], 1, ex("songs_guess", "")),
      recall=("What did you do again on the songs, with less help?", ["Trained a model on labels", "Cleaned, scaled, found the nearest neighbours, and judged the picks", "Nothing new"], 1, "The same idea, most alike, on numbers instead of words.")),
    C("Pick another song", "songs.py", "Your own experiment: change the favourite. Try Old Town Road first.",
      "The favourite line now says Old Town Road. The tab shows no white dot.", 'favourite = "Blinding Lights"', 'favourite = "Old Town Road"'),
    R("Find songs like Old Town Road", "songs.py", "Then try a song you love, spelled as in the data.", ex("songs2"), "song_picks.csv"),
]}


m55 = {"title": "Film or show? A classifier on the same words", "goal": "By the end of this part you will have used the same word weights to predict if a title is a film or a show, and caught a column that gives the answer away.", "steps": [
    W("Predict film or show from the description", "classify.py", "Word weights aren't only for finding alike titles. A model can learn from them too, as the spam filter did from word counts.",
      "Some lines in colour, with words in place of the ___. The tab of classify.py shows no white dot.", CLASSIFY,
      "The same split, baseline and score as in Spam Catcher, with TF-IDF weights in place of counts. `stratify=df[\"type\"]` keeps the same share of shows in both parts.",
      blanks=blank(CLASSIFY, ('model.fit(vec.fit_transform(train_x), train_y)', 'model.___(vec.___(train_x), train_y)')),
      think="Which method trains the model? And which vectorizer method learns the words and weighs them in one go?"),
    R("Predict film or show", "classify.py", "Compare with always saying Movie.", ex("type1"), "type_score.csv",
      guess=("Always saying Movie is right about 7 times in 10. From the description's words, how often will the model be right?", ["About the same", "A little better: about 75%", "About 99%"], 1, ex("type1_guess", ""))),
    C("Add the genres", "classify.py", "An experiment: give it the genres too, as in the recommender.",
      "The text line now adds df[\"genres\"]. The tab shows no white dot.",
      'text = df["description"]', 'text = df["genres"] + " " + df["description"]'),
    R("Predict with the genres", "classify.py", "Compare, then look at a genre name, like InternationalTVShows.", ex("type2"), "type_score.csv",
      guess=("With the genres added, how often will it be right?", ["About 80%, the same", "Almost always: some genre names say TV in them"], 1, ex("type2_guess", "")),
      recall=("Why is the score with genres too good to trust as a test of reading descriptions?", ["Genres are wrong", "Genre names like TVDramas say the answer: the model reads it, it doesn't work it out", "It is a bug"], 1, "A column that holds the answer, here in its words, is a leak. Ask what each input really tells the model.")),
]}

course = {
    "idea": {
        "title": "What Should I Watch Next?",
        "pitch": "Build a recommender for 7,787 Netflix films and shows: weigh words, measure how alike two titles are, add genres and people until Breaking Bad gives Better Call Saul, then find songs that sound like your favourite.",
        "whyItFits": "Recommenders choose what billions of people watch and hear. This one is built from plain ideas you can see at work, it gives answers you can judge yourself, and it shows that a score is only a stand-in for what you want.",
        "skillsTaught": ["TF-IDF: words that matter", "Cosine similarity", "Recommending the most alike", "Judging against random picks", "Choosing what goes in the text", "Nearest neighbours on numbers"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that clean 7,787 Netflix titles and recommend 5 for any favourite, judged against random picks, from descriptions alone to genres and people, and a song finder for Billboard hits.",
        "mock": {"blocks": [
            {"kind": "header", "label": "What Should I Watch Next?"},
            {"kind": "table", "label": "Word weights"},
            {"kind": "text", "label": "Like Breaking Bad: Better Call Saul…"},
            {"kind": "table", "label": "Picks against random"},
            {"kind": "text", "label": "Songs that sound alike"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m55, m6],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
