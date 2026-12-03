# Builds src/core/courses/pokemon-groups.json. Run: python3 build.py <out.json> [expects.json]
import json, sys

URL = "https://raw.githubusercontent.com/lgreski/pokemonData/master/Pokemon.csv"
FOOD = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2018/2018-09-04/fastfood_calories.csv"
E = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}
def ex(key, fallback="It runs with no error."):
    return E.get(key, fallback)


import re as _re
_WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five".split()
def _count(expect, code):
    """The "N lines in colour" in a write step's text, counted from its code (blank lines too, as the editor shows them)."""
    n = len(code.strip("\n").split("\n"))
    return _re.sub(r"^\S+?(?=( more)? lines? in colour)", _WORDS[n].capitalize(), expect)

def W(title, file, why, expect, code, explain, blanks=None, think=None, search=None):
    s = {"type": "write", "title": title, "file": file, "why": why, "expect": _count(expect, code), "code": code.strip("\n"), "explain": explain}
    if blanks: s["blanks"] = blanks.strip("\n"); s["think"] = think
    if search: s["search"] = search
    return s

def G(title, file, why, expect, code, explain):
    return {"type": "given", "title": title, "file": file, "why": why, "expect": expect, "code": code.strip("\n"), "explain": explain}

def R(title, file, why, expect, makes, guess=None, look=None, recall=None):
    s = {"type": "run", "title": title, "file": file, "why": why, "expect": expect, "makes": makes}
    if look: s["look"] = look
    if recall:
        q, c, a, e = recall
        s.update({"recall": q, "recallChoices": c, "recallAnswer": a, "recallExplain": e})
    if guess:
        q, c, a, e = guess
        s["guess"] = {"question": q, "choices": c, "answer": a, "explain": e}
    return s

def C(title, file, why, expect, replaces, line):
    return {"type": "change", "title": title, "file": file, "why": why, "expect": expect, "replaces": replaces, "line": line}

def blank(code, *pairs):
    for old, new in pairs:
        assert old in code, old
        code = code.replace(old, new, 1)
    return code

STATS = 'stats = ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"]'

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_pokemon.csv")
print(df.shape)
print(df[["Name", "Form", "Type1", "Total", "HP", "Attack", "Speed"]].head())
print(f"Rows with a special form: {(df['Form'].str.strip() != '').sum()}")
''' + STATS + '''
print(df[stats].describe().round(0))
print(f"Total is the six stats added up: {(df[stats].sum(axis=1) == df['Total']).all()}")
df[stats].describe().to_csv("stat_summary.csv")
'''
CLEAN = '''
import pandas as pd

df = pd.read_csv("raw_pokemon.csv")
df = df[df["Form"].str.strip() == ""]
df = df.drop_duplicates("Name")
print(f"{len(df)} Pokémon, one row each")
df.to_csv("clean_pokemon.csv", index=False)
'''
PLOT = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("clean_pokemon.csv")
plt.scatter(df["Attack"], df["Defense"], s=8, alpha=0.5)
for name in ["Pikachu", "Snorlax", "Shuckle", "Mewtwo", "Magikarp"]:
    row = df[df["Name"] == name].iloc[0]
    plt.annotate(name, (row["Attack"], row["Defense"]))
plt.xlabel("Attack")
plt.ylabel("Defense")
plt.savefig("attack_defense.png")
'''
SCALE = '''
import pandas as pd
from sklearn.preprocessing import StandardScaler

df = pd.read_csv("clean_pokemon.csv")
''' + STATS + '''
print(df[stats].agg(["mean", "std"]).round(1))
scaled = StandardScaler().fit_transform(df[stats])
scaled = pd.DataFrame(scaled, columns=stats)
print(scaled.agg(["mean", "std"]).round(1))
scaled.to_csv("scaled_stats.csv", index=False)
'''
CLUSTER = '''
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

df = pd.read_csv("clean_pokemon.csv")
''' + STATS + '''
scaled = StandardScaler().fit_transform(df[stats])
kmeans = KMeans(n_clusters=3, n_init=10, random_state=0)
df["group"] = kmeans.fit_predict(scaled)
print(f"Silhouette: {silhouette_score(scaled, df['group']):.3f}")
print(df["group"].value_counts().sort_index())
print(df.groupby("group")[stats].mean().round(0))
df.to_csv("grouped.csv", index=False)
'''
NAMES = '''
for group, members in df.groupby("group"):
    strongest = members.sort_values("Total", ascending=False)["Name"].head(6)
    print(f"Group {group}: {', '.join(strongest)}")
for name in ["Pikachu", "Snorlax", "Shuckle", "Gengar", "Mewtwo"]:
    print(f"{name} is in group {df.loc[df['Name'] == name, 'group'].iloc[0]}")
'''
ELBOW = '''
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans

df = pd.read_csv("clean_pokemon.csv")
''' + STATS + '''
scaled = StandardScaler().fit_transform(df[stats])
spread = []
for k in range(1, 11):
    kmeans = KMeans(n_clusters=k, n_init=10, random_state=0)
    kmeans.fit(scaled)
    spread.append(kmeans.inertia_)
    print(f"{k} groups: spread {kmeans.inertia_:.0f}")
plt.plot(range(1, 11), spread, marker="o")
plt.xlabel("number of groups")
plt.ylabel("spread inside the groups")
plt.savefig("elbow.png")
'''
FIND = '''
import pandas as pd

df = pd.read_csv("grouped.csv")
favourite = "Pikachu"
group = df.loc[df["Name"] == favourite, "group"].iloc[0]
print(f"{favourite} is in group {group}")
others = df[df["group"] == group].sort_values("Total", ascending=False)
print("The strongest Pokémon like it:", list(others["Name"].head(8)))
with open("my_group.txt", "w") as f:
    f.write(f"{favourite}: group {group}\\n")
'''
PCA = '''
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.preprocessing import StandardScaler
from sklearn.decomposition import PCA

df = pd.read_csv("grouped.csv")
''' + STATS + '''
scaled = StandardScaler().fit_transform(df[stats])
pca = PCA(n_components=2)
flat = pca.fit_transform(scaled)
print(f"The {pca.n_components_} directions keep {pca.explained_variance_ratio_.sum() * 100:.1f}% of the spread")
plt.scatter(flat[:, 0], flat[:, 1], c=df["group"], s=8, cmap="tab10")
for name in ["Pikachu", "Snorlax", "Shuckle", "Mewtwo"]:
    i = df.index[df["Name"] == name][0]
    plt.annotate(name, (flat[i, 0], flat[i, 1]))
plt.savefig("groups_map.png")
'''
FOOD1 = f'''
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans

df = pd.read_csv("{FOOD}")
cols = ["calories", "total_fat", "total_carb", "sugar", "protein", "sodium"]
df = df.dropna(subset=cols)
print(f"{{len(df)}} menu items")
df.to_csv("clean_food.csv", index=False)
'''
FOOD2 = '''
scaled = StandardScaler().fit_transform(df[cols])
kmeans = KMeans(n_clusters=4, n_init=10, random_state=0)
df["group"] = kmeans.fit_predict(scaled)
print(df.groupby("group")[cols].mean().round(0))
for group, items in df.groupby("group"):
    print(f"Group {group} ({len(items)} items):", list(items["item"].head(4)))
df.to_csv("food_groups.csv", index=False)
'''

m1 = {"title": "Get the Pokémon", "goal": "By the end of this part you will have clean_pokemon.csv: every Pokémon from generations 1 to 9, once each, with its six battle stats.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the Pokémon...")
df = pd.read_csv(url)
df.to_csv("raw_pokemon.csv", index=False)
print(f"Saved {{len(df)}} rows to raw_pokemon.csv")
''',
      "Every Pokémon and its battle stats, from generation 1 (Bulbasaur) to 9, kept by a fan on GitHub. Each row has six stats: HP (how much damage it takes), Attack and Sp. Atk (physical and special hits), Defense and Sp. Def, and Speed."),
    R("Download the Pokémon", "fetch_data.py", "Now the data is in your folder as raw_pokemon.csv.", ex("fetch"), "raw_pokemon.csv"),
    W("Look at the Pokémon before you use them", "look.py", "You look first: how many rows, which columns, the spread of each stat, and one thing that would trick a model.",
      "Eleven lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "Some Pokémon have several rows: a Mega form, a regional form. `str.strip()` takes off spaces, and a Form that is empty after that is the normal form. `describe()` gives each stat's average, smallest and largest. The last check adds up the six stats of each row (`sum(axis=1)`) and asks if that is Total for every row (`all()`).",
      blanks=blank(LOOK, ('print(df[stats].describe().round(0))', 'print(df[stats].___().round(0))')),
      think="Which pandas method gives the count, average, smallest and largest of each column?", search="pandas describe"),
    R("Look at the Pokémon", "look.py", "Read the stats table and the last line.", ex("look"), "stat_summary.csv",
      guess=("Total is a column of its own. Is it simply the six stats added up?", ["Yes, for every Pokémon", "No, it has a bonus for legendaries"], 0, ex("look_guess", "")),
      recall=("Why leave Total out when you group Pokémon by their stats?", ["It has gaps", "It is only the six stats added up, so it adds nothing new and counts them twice", "It is text"], 1, "A column made from other columns gives no new facts. It would only make the overall size count twice.")),
    W("Keep one row per Pokémon", "clean.py", "Mega Charizard and Charizard are both Charizard. To find groups of Pokémon, each one should count once.",
      "Seven lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "The first filter keeps the normal forms. A few names are still in twice, so `drop_duplicates(\"Name\")` keeps the first row of each name.",
      blanks=blank(CLEAN, ('df = df.drop_duplicates("Name")', 'df = df.___("Name")')),
      think="Which method keeps only the first row of each name?"),
    R("Clean the Pokémon", "clean.py", "Every later script reads clean_pokemon.csv.", ex("clean"), "clean_pokemon.csv"),
]}

m2 = {"title": "Look for groups by eye", "goal": "By the end of this part you will have a picture of every Pokémon's Attack against its Defense, and you will have seen that some groups are there, but two stats can't show them all.", "steps": [
    W("Draw Attack against Defense", "plot.py", "Before a computer looks for groups, you do: one dot per Pokémon, with five famous ones named.",
      "Twelve lines in colour. The tab of plot.py shows no white dot.", PLOT,
      "`scatter` draws one dot per Pokémon. `s=8` makes the dots small, and `alpha=0.5` see-through, so crowded places look darker. The `for` loop finds each named Pokémon's row and writes its name at its dot (`annotate`)."),
    R("Draw the picture", "plot.py", "Find the five names on the picture.", ex("plot"), "attack_defense.png",
      look="Most dots are in one big cloud, with no clear gaps between groups. Shuckle sits alone at the top left: almost no attack, the highest defense of all. Magikarp is at the far left, with an Attack of 10. Mewtwo and Snorlax are on the right, with high attack.",
      guess=("Shuckle is famous among players. Where do you think it is on the picture?", ["In the middle of the cloud", "Top left: tiny attack, huge defense", "Far right: huge attack"], 1, ex("plot_guess", ""))),
]}

m3 = {"title": "Put every stat on the same scale", "goal": "By the end of this part you will have every stat with an average of 0 and a spread of 1, so no stat counts more than another when the computer measures how alike two Pokémon are.", "steps": [
    W("Scale the six stats", "scale.py", "To find groups, the computer measures the distance between Pokémon. A stat with big numbers would count more than one with small numbers. Scaling makes them count the same.",
      "Eleven lines in colour, with a word in place of the ___. The tab of scale.py shows no white dot.", SCALE,
      "`agg([\"mean\", \"std\"])` gives each stat's average and its standard deviation, how far values usually are from the average. `StandardScaler` takes the average off each stat and divides by its standard deviation. After that, a 1 means one usual step above average, for every stat.",
      blanks=blank(SCALE, ('scaled = StandardScaler().fit_transform(df[stats])', 'scaled = ___().fit_transform(df[stats])')),
      think="Which scikit-learn tool puts each column at an average of 0 and a spread of 1? You used it on the car course if you did it.", search="StandardScaler"),
    R("Scale the stats", "scale.py", "Compare the two tables: before and after.", ex("scale"), "scaled_stats.csv",
      guess=("After StandardScaler, what is every stat's average and spread (std)?", ["Average 0, spread 1", "Average 50, spread 10", "They stay as they were"], 0, ex("scale_guess", "")),
      recall=("Why scale the stats before you group by distance?", ["To make the numbers smaller", "So a stat with bigger numbers doesn't count more in the distance", "K-means can't read whole numbers"], 1, "Distance adds up differences. Without scaling, a stat that spreads more would decide the groups alone.")),
]}

m4 = {"title": "Let the computer find groups", "goal": "By the end of this part you will have run k-means, a model that finds groups with no labels at all, and read what each group of Pokémon has in common.", "steps": [
    W("Find 3 groups with k-means", "cluster.py", "No one tells k-means what the groups are. It puts 3 centres among the Pokémon, gives each Pokémon to its nearest centre, moves each centre to the middle of its Pokémon, and repeats.",
      "Fifteen lines in colour, with a number and a word in place of the ___. The tab of cluster.py shows no white dot.", CLUSTER,
      "`silhouette_score` scores the groups from -1 to 1: near 1, each Pokémon is much nearer its own group than the next one; near 0, the groups touch. `KMeans(n_clusters=3)` looks for 3 groups. `n_init=10` tries 10 different starts and keeps the best. `random_state=0` makes it the same every time. `fit_predict` finds the groups and gives each Pokémon its group number, 0 to 2. `groupby(\"group\")[stats].mean()` is each group's average Pokémon.",
      blanks=blank(CLUSTER, ('kmeans = KMeans(n_clusters=3, n_init=10, random_state=0)', 'kmeans = KMeans(n_clusters=___, n_init=10, random_state=0)'), ('df["group"] = kmeans.fit_predict(scaled)', 'df["group"] = kmeans.___(scaled)')),
      think="How many groups does this step ask for? And which method both finds the groups and gives each Pokémon its group?", search="sklearn KMeans"),
    R("Find the groups", "cluster.py", "Read each group's average stats: what does each group have in common?", ex("k3"), "grouped.csv",
      guess=("K-means gets no names, no types, no labels: only six numbers per Pokémon. Will its groups mean anything?", ["No: without labels the groups are random", "Yes: weak, strong and in between, from the stats alone"], 1, ex("k3_guess", "")),
      recall=("What is different about k-means from the models that predict a label?", ["It is faster", "It gets no labels: it finds groups in the data by itself", "It only works on pictures"], 1, "That is unsupervised learning: no right answers to learn from, only the data's own shape.")),
    W("Name the strongest in each group", "cluster.py", "Numbers are hard to picture. The strongest Pokémon of each group, and where some famous ones landed, show what each group is.",
      "Six more lines in colour. The tab shows no white dot.", NAMES,
      "`for group, members in df.groupby(\"group\")` goes through the groups one by one. `sort_values(\"Total\", ascending=False)` puts the strongest first. `df.loc[df[\"Name\"] == name, \"group\"]` is the group of one Pokémon."),
    R("Meet the groups", "cluster.py", "Read the names: can you name each group in a word?", ex("k3names"), "grouped.csv"),
    C("Group without scaling", "cluster.py", "An experiment: skip the scaling, and give k-means the raw stats.",
      "The scaled line now says scaled = df[stats]. The tab shows no white dot.",
      "scaled = StandardScaler().fit_transform(df[stats])", "scaled = df[stats]"),
    R("Find groups in the raw stats", "cluster.py", "Compare the group averages with the scaled run.", ex("raw"), "grouped.csv",
      guess=("Without scaling, will k-means find the same 3 groups?", ["Almost the same groups", "Very different groups"], 0, ex("raw_guess", ""))),
    C("Put the scaling back", "cluster.py", "Back to scaled stats, so every stat counts the same.",
      "The scaled line uses StandardScaler again. The tab shows no white dot.",
      "scaled = df[stats]", "scaled = StandardScaler().fit_transform(df[stats])"),
]}

m5 = {"title": "How many groups?", "goal": "By the end of this part you will have measured how tight the groups are for 1 to 10 groups, drawn it, and chosen a number of groups from the picture.", "steps": [
    W("Try 1 to 10 groups", "elbow.py", "More groups always fit tighter: 985 groups would fit perfectly, and mean nothing. The question is where adding a group stops helping much.",
      "Sixteen lines in colour, with a word in place of the ___. The tab of elbow.py shows no white dot.", ELBOW,
      "`inertia_` is how spread out each group is around its centre, all added up: the smaller, the tighter. The loop tries k from 1 to 10 and keeps each spread, and the picture draws them.",
      blanks=blank(ELBOW, ('    spread.append(kmeans.inertia_)', '    spread.append(kmeans.___)')),
      think="Which KMeans attribute measures how spread out the groups are? It ends with an underscore."),
    R("Draw the spread for each number of groups", "elbow.py", "Look at the bend in the line.", ex("elbow"), "elbow.png",
      look="The line falls steeply at first, then more and more gently. There is no sharp corner: the bend is around 4 to 6 groups.",
      guess=("Going from 1 group to 2 makes the spread fall a lot. What about going from 9 groups to 10?", ["It falls just as much", "It falls only a little", "It goes up"], 1, ex("elbow_guess", ""))),
    C("Ask for 5 groups", "cluster.py", "From the picture, 5 groups is past the steep part. Try it in cluster.py.",
      "The kmeans line now says n_clusters=5. The tab shows no white dot.",
      "kmeans = KMeans(n_clusters=3, n_init=10, random_state=0)", "kmeans = KMeans(n_clusters=5, n_init=10, random_state=0)"),
    R("Meet the 5 groups", "cluster.py", "Read the averages and the names again. Name each group yourself.", ex("k5"), "grouped.csv",
      guess=("Snorlax has huge HP and Attack but is slow. Shuckle has almost no attack and huge defense. With 5 groups, will they be in the same group?", ["Yes: both are slow", "No: they are different kinds of Pokémon"], 1, ex("k5_guess", "")),
      recall=("How do you choose the number of groups for k-means?", ["Always 3", "Try many, draw the spread, and pick where adding groups stops helping much, then check the groups make sense", "The most groups possible"], 1, "There is no single right number. The bend in the picture, and groups you can name, are the usual guide.")),
]}

m6 = {"title": "Find your favourite", "goal": "By the end of this part you will have found the group of any Pokémon you like, and the strongest Pokémon like it.", "steps": [
    W("Find Pikachu's group", "find.py", "A group is useful when it answers a question: which Pokémon are like my favourite?",
      "Ten lines in colour. The tab of find.py shows no white dot.", FIND,
      "`df.loc[df[\"Name\"] == favourite, \"group\"].iloc[0]` is the group of the Pokémon named favourite. `others` is every Pokémon in that group, strongest first. The answer is saved in my_group.txt."),
    R("Find Pikachu's group", "find.py", "Read the list: are these Pokémon like Pikachu?", ex("find"), "my_group.txt"),
    C("Try another Pokémon", "find.py", "Change the favourite. Snorlax first; then any Pokémon you like, spelled as in the data.",
      "The favourite line now says Snorlax. The tab shows no white dot.", 'favourite = "Pikachu"', 'favourite = "Snorlax"'),
    R("Find Snorlax's group", "find.py", "Now change the name to your own favourite and run it again.", ex("find2"), "my_group.txt"),
]}

m7 = {"title": "A map of all the groups", "goal": "By the end of this part you will have squeezed six stats into two directions, and drawn every Pokémon on one map, coloured by its group.", "steps": [
    W("Squeeze six stats into two", "pca.py", "You can't draw six dimensions. PCA finds the two directions in which the Pokémon differ the most, and puts each Pokémon on them, like a shadow on a wall.",
      "Seventeen lines in colour, with a number in place of the ___. The tab of pca.py shows no white dot.", PCA,
      "`PCA(n_components=2)` keeps the 2 directions with the most spread. `explained_variance_ratio_` says how much of the spread each one keeps. `c=df[\"group\"]` colours each dot by the group it got in cluster.py.",
      blanks=blank(PCA, ('pca = PCA(n_components=2)', 'pca = PCA(n_components=___)')),
      think="How many directions can you draw on a flat picture?", search="sklearn PCA"),
    R("Draw the map", "pca.py", "Look at the colours: are the groups in their own places?", ex("pca"), "groups_map.png",
      look="Five colours, each mostly in its own area. Left to right runs from weak to strong: Mewtwo is far to one side. Shuckle sits apart, at the edge of its colour.",
      guess=("Six stats squeezed into two directions. How much of the Pokémon's spread will the map keep?", ["All of it", "About two thirds", "Under a tenth"], 1, ex("pca_guess", ""))),
    C("Keep three directions", "pca.py", "An experiment: a third direction. The map still draws the first two, but the first line says how much three keep.",
      "The pca line now says n_components=3. The tab shows no white dot.",
      "pca = PCA(n_components=2)", "pca = PCA(n_components=3)"),
    R("Measure three directions", "pca.py", "Read the first line: how much does the third direction add?", ex("pca3"), "groups_map.png"),
]}

m8 = {"title": "Do it again on new data: fast food", "goal": "By the end of this part you will have used the ideas of this course on new data, with less help: 514 fast food menu items, grouped by their nutrition, with no labels.", "steps": [
    W("Load the menu items", "food.py", "New data: the menus of 8 fast food restaurants, with the nutrition of each item.",
      "Eleven lines in colour, with a word in place of the ___. The tab of food.py shows no white dot.", FOOD1,
      "The menus come from fastfoodnutrition.org, shared by the TidyTuesday project. `dropna(subset=cols)` drops items with a gap in one of the six columns.",
      blanks=blank(FOOD1, ('df = df.dropna(subset=cols)', 'df = df.___(subset=cols)')),
      think="Which method drops the rows with a gap?"),
    R("Load the menus", "food.py", "How many items are left?", ex("food_load"), "clean_food.csv"),
    W("Scale and group the items", "food.py", "The same two steps as for the Pokémon: scale, then k-means. Here 4 groups.",
      "Seven more lines in colour, with words and a number in place of the ___. The tab shows no white dot.", FOOD2,
      "Calories are in hundreds and sugar in tens, so scaling matters even more here.",
      blanks=blank(FOOD2, ('scaled = StandardScaler().fit_transform(df[cols])', 'scaled = ___().fit_transform(df[cols])'), ('kmeans = KMeans(n_clusters=4, n_init=10, random_state=0)', 'kmeans = KMeans(n_clusters=___, n_init=10, random_state=0)'), ('df["group"] = kmeans.fit_predict(scaled)', 'df["group"] = kmeans.___(scaled)')),
      think="Which tool scales? How many groups does this step ask for? Which method finds the groups and gives each item its group?"),
    R("Meet the menu groups", "food.py", "Read the averages and the items: name each group.", ex("food"), "food_groups.csv",
      guess=("One of the 4 groups is tiny. What do you think is in it?", ["Drinks", "Salads", "Giant sharing meals, like 40 chicken nuggets"], 2, ex("food_guess", "")),
      recall=("What did you do again on the menus, with less help?", ["Trained a model on labels", "Cleaned, scaled, and found groups with k-means, then named them", "Nothing new"], 1, "The same steps on new data, on your own: that is how you know you have them.")),
    C("Ask for 6 groups", "food.py", "Your own experiment: more groups. Do the new ones mean something?",
      "The kmeans line now says n_clusters=6. The tab shows no white dot.",
      "kmeans = KMeans(n_clusters=4, n_init=10, random_state=0)", "kmeans = KMeans(n_clusters=6, n_init=10, random_state=0)"),
    R("Meet 6 menu groups", "food.py", "Which group split in two?", ex("food6"), "food_groups.csv"),
]}

course = {
    "idea": {
        "title": "Pokémon Scout",
        "pitch": "Let the computer sort every Pokémon into groups from their battle stats alone, with no labels: tanks, walls, speedsters and legendaries, found by k-means.",
        "whyItFits": "Every Pokémon from generation 1 to 9, six numbers each. A new kind of ML: no right answers to learn from, only the data's own shape, and groups you can check with what you know about Pokémon.",
        "skillsTaught": ["Unsupervised learning", "Scaling for distances", "K-means clustering", "Choosing how many groups", "PCA: a map of many columns", "Naming what a model found"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that clean every Pokémon, scale their stats, find groups with k-means, choose how many with a spread picture, find any Pokémon's group, draw a map of all groups, and group fast food menus the same way.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Pokémon Scout"},
            {"kind": "chart", "label": "Attack against Defense"},
            {"kind": "chart", "label": "Spread for 1 to 10 groups"},
            {"kind": "chart", "label": "A map of the 5 groups"},
            {"kind": "text", "label": "Your favourite's group"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
