// Real data for AI-made ML plans: a hand-checked list of free datasets that download with no login. The AI picks one;
// it never makes up data or a URL (it invents links and column names that look real). Plain code holds it to this
// list (tutorPlan.ts), and `npm run check:datasets` checks that each link still downloads with these columns.

export interface Dataset {
  id: string;
  title: string;
  /** Where it comes from, for the learner: who made it. */
  source: string;
  /** Each file to load with pd.read_csv, word for word. More than one: the same table in parts (concat them). */
  urls: string[];
  /** pd.read_csv's sep=, when it isn't a comma. */
  sep?: string;
  rows: string;
  /** Columns the code may use: all are in the file (the check reads its first line). */
  columns: string[];
  /** What a beginner model can predict from it. */
  predict: string;
  /** What's wrong with it, to look at and clean: the part of real data that made-up data hides. */
  messy: string;
}

const SEABORN = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master";

export const DATASETS: Dataset[] = [
  {
    id: "premier-league",
    title: "Premier League match results (2022-23 and 2023-24 seasons)",
    source: "football-data.co.uk, which has collected English football results and betting odds since 1993",
    urls: ["https://www.football-data.co.uk/mmz4281/2223/E0.csv", "https://www.football-data.co.uk/mmz4281/2324/E0.csv"],
    rows: "380 matches per season",
    columns: ["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG", "FTR", "HS", "AS", "HST", "AST", "HC", "AC", "B365H", "B365D", "B365A"],
    predict: "FTR, the full-time result (H home win, D draw, A away win)",
    messy:
      "short column names to decode (FTHG = full-time home goals, HST = home shots on target, B365H = Bet365's odds of a home win); dates as text (pd.to_datetime with dayfirst=True); and a trap: shots and goals are only known after the match, so a model that predicts before kickoff may use only the betting odds or each team's earlier matches",
  },
  {
    id: "penguins",
    title: "Palmer penguins",
    source: "Dr. Kristen Gorman and the Palmer Station research base in Antarctica, who measured 344 penguins",
    urls: [`${SEABORN}/penguins.csv`],
    rows: "344 penguins",
    columns: ["species", "island", "bill_length_mm", "bill_depth_mm", "flipper_length_mm", "body_mass_g", "sex"],
    predict: "species (Adelie, Chinstrap or Gentoo) from the body measurements",
    messy: "some penguins have missing measurements or sex (NaN); island and sex are words, not numbers",
  },
  {
    id: "titanic",
    title: "Titanic passengers",
    source: "the passenger list of the Titanic, which sank in 1912",
    urls: [`${SEABORN}/titanic.csv`],
    rows: "891 passengers",
    columns: ["survived", "pclass", "sex", "age", "sibsp", "parch", "fare", "embarked", "class", "who", "deck", "alone"],
    predict: "survived (1 or 0)",
    messy: "about 1 age in 5 is missing and most of deck is missing; sex and embarked are words; class and pclass say the same thing twice",
  },
  {
    id: "car-mpg",
    title: "Car fuel use (1970s and 1980s cars)",
    source: "Carnegie Mellon University's car data, kept by the UCI Machine Learning Repository",
    urls: [`${SEABORN}/mpg.csv`],
    rows: "398 cars",
    columns: ["mpg", "cylinders", "displacement", "horsepower", "weight", "acceleration", "model_year", "origin", "name"],
    predict: "mpg, miles per gallon (a number)",
    messy: "a few cars have no horsepower (NaN); origin is a word (usa, europe, japan)",
  },
  {
    id: "diamonds",
    title: "Diamond prices",
    source: "prices and grades of almost 54,000 diamonds, collected for the ggplot2 charting tool",
    urls: [`${SEABORN}/diamonds.csv`],
    rows: "53,940 diamonds",
    columns: ["carat", "cut", "color", "clarity", "depth", "table", "price", "x", "y", "z"],
    predict: "price in dollars (a number)",
    messy: "cut, color and clarity are grades in words with an order (Fair < Good < Very Good < Premium < Ideal); a few diamonds have a size (x, y or z) of 0, which can't be real",
  },
  {
    id: "nyc-taxis",
    title: "New York taxi trips (March 2019)",
    source: "New York City's Taxi and Limousine Commission, which publishes its trips",
    urls: [`${SEABORN}/taxis.csv`],
    rows: "6,433 trips",
    columns: ["pickup", "dropoff", "passengers", "distance", "fare", "tip", "tolls", "total", "color", "payment", "pickup_borough", "dropoff_borough"],
    predict: "tip in dollars, or fare from the distance",
    messy: "times are text (pd.to_datetime); some trips have no payment or borough (NaN); cash tips show as 0 because the driver doesn't record them",
  },
  {
    id: "restaurant-tips",
    title: "Restaurant tips",
    source: "one waiter who wrote down every table's bill and tip for a few months",
    urls: [`${SEABORN}/tips.csv`],
    rows: "244 meals (small: fast to train, easy to overfit)",
    columns: ["total_bill", "tip", "sex", "smoker", "day", "time", "size"],
    predict: "tip in dollars (a number)",
    messy: "sex, smoker, day and time are words; only 244 rows, so the test score jumps a lot from one split to another",
  },
  {
    id: "red-wine",
    title: "Red wine quality",
    source: "the University of Minho in Portugal: lab tests and taste scores of 1,599 red wines, kept by the UCI Machine Learning Repository",
    urls: ["https://archive.ics.uci.edu/ml/machine-learning-databases/wine-quality/winequality-red.csv"],
    sep: ";",
    rows: "1,599 wines",
    columns: ["fixed acidity", "volatile acidity", "citric acid", "residual sugar", "chlorides", "density", "pH", "sulphates", "alcohol", "quality"],
    predict: "quality, a taste score from 3 to 8",
    messy: "the file uses ; between values, not commas (sep=\";\"); column names have spaces; most wines score 5 or 6, so few examples of very good or very bad ones",
  },
  {
    id: "spotify-tracks",
    title: "Spotify tracks and their audio features",
    source: "about 114,000 Spotify songs in 114 genres, with the audio features Spotify's own API gives each song, shared on Hugging Face",
    urls: ["https://huggingface.co/datasets/maharshipandya/spotify-tracks-dataset/resolve/main/dataset.csv"],
    rows: "114,000 songs (20 MB)",
    columns: ["track_id", "artists", "track_name", "popularity", "duration_ms", "explicit", "danceability", "energy", "loudness", "speechiness", "acousticness", "instrumentalness", "liveness", "valence", "tempo", "track_genre"],
    predict: "track_genre (pick 3 to 5 genres that sound different, like classical, metal and hip-hop), or popularity (0 to 100)",
    messy: "the first column has no name (an old row number: drop it); the same song can appear more than once, in different genres (drop_duplicates on track_id)",
  },
  {
    id: "boston-marathon",
    title: "Boston Marathon 2014 results, with each runner's split times",
    source: "the Boston Athletic Association's official results, collected by Bill Mill on GitHub",
    urls: ["https://raw.githubusercontent.com/llimllib/bostonmarathon/master/results/2014/results.csv"],
    rows: "about 32,000 runners",
    columns: ["bib", "name", "age", "gender", "country", "state", "city", "5k", "10k", "20k", "half", "25k", "30k", "35k", "40k", "official", "pace", "overall", "genderdiv", "division"],
    predict: "official, the finish time in minutes, from age, gender and the early split times (5k, 10k, half), like a running app's race-time predictor",
    messy:
      "times are minutes as numbers (168.28 = 2 h 48 min); a missed split is \"-\", not empty, so the split columns load as text (pd.to_numeric with errors=\"coerce\"); pace is minutes per mile; 53 bibs start with W (wheelchair racers, much faster: drop them); and a trap: the 35k and 40k splits almost give away the finish time, so a fair model uses only the early ones",
  },
  {
    id: "olympics",
    title: "Olympic athletes 1896 to 2016, with height, weight, sport and medals",
    source: "sports-reference.com's Olympic history, collected by Randi Griffin and shared by the TidyTuesday project",
    urls: ["https://raw.githubusercontent.com/rfordatascience/tidytuesday/master/data/2021/2021-07-27/olympics.csv"],
    rows: "271,000 rows: one per athlete per event (36 MB)",
    columns: ["id", "name", "sex", "age", "height", "weight", "team", "noc", "games", "year", "season", "city", "sport", "event", "medal"],
    predict:
      "sport from height, weight, age and sex (pick 3 or 4 sports with different bodies, like Gymnastics, Basketball, Swimming and Weightlifting), or whether an athlete wins a medal",
    messy:
      "one row per event, not per athlete (Michael Phelps has 30 rows): drop_duplicates on id and games before counting people; medal is empty (NaN) for no medal, which is most rows; height and weight are missing for most athletes before 1960 (79%), so keep later years; team medals count once per team member",
  },
  {
    id: "medical-costs",
    title: "Medical insurance costs",
    source: "the book Machine Learning with R by Brett Lantz, made from US Census numbers",
    urls: ["https://raw.githubusercontent.com/stedy/Machine-Learning-with-R-datasets/master/insurance.csv"],
    rows: "1,338 people",
    columns: ["age", "sex", "bmi", "children", "smoker", "region", "charges"],
    predict: "charges, a year's medical costs in dollars, from age, bmi, smoker and the rest",
    messy:
      "text columns (sex, smoker, region) must become numbers (pd.get_dummies); one row is there twice (drop_duplicates); charges are skewed: smokers pay about 4 times more on average (32,050 against 8,434 dollars), so a straight line misses a lot",
  },
  {
    id: "diabetes",
    title: "Diabetes in Pima women",
    source: "the US National Institute of Diabetes, from a long study of Pima women in Arizona (all 21 or older)",
    urls: ["https://raw.githubusercontent.com/plotly/datasets/master/diabetes.csv"],
    rows: "768 women",
    columns: ["Pregnancies", "Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI", "DiabetesPedigreeFunction", "Age", "Outcome"],
    predict: "Outcome, diabetes or not (1 or 0), from glucose, BMI, age and the rest",
    messy:
      "missing values are 0, not empty: a blood pressure or BMI of 0 is impossible (Insulin is 0 in 374 rows, SkinThickness in 227): replace them with NaN, then fill or drop; only 35% have diabetes, so guessing \"no\" every time is already right 65% of the time",
  },
  {
    id: "co2",
    title: "CO2 emissions by country and year",
    source: "Our World in Data, at the University of Oxford",
    urls: ["https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv"],
    rows: "about 56,000 rows: one per country per year, from 1750 (15 MB)",
    columns: ["country", "year", "iso_code", "population", "gdp", "co2", "co2_per_capita", "coal_co2", "oil_co2", "gas_co2"],
    predict: "co2 (a number) from a country's population, gdp and year",
    messy: "most early years have no numbers (NaN); some rows are not countries but groups (Africa, Asia, Europe…) and have no iso_code: drop them or they count twice",
  },
];

/** Every URL a plan may load, word for word. */
export const DATASET_URLS: ReadonlySet<string> = new Set(DATASETS.flatMap((d) => d.urls));

/** The list as the AI sees it, for the plan (full) or the ideas (short). */
export function datasetMenu(full: boolean): string {
  return DATASETS.map((d) => {
    if (!full) return `- ${d.title}: ${d.rows}. Predict ${d.predict}.`;
    const load = d.urls.map((u) => `pd.read_csv("${u}"${d.sep ? `, sep="${d.sep}"` : ""})`).join(" and ");
    return `- ${d.title} (${d.rows}). From ${d.source}.\n  Load: ${load}\n  Columns: ${d.columns.join(", ")}\n  Predict: ${d.predict}\n  Messy: ${d.messy}`;
  }).join("\n");
}

/** The web addresses in code. */
export function urlsIn(code: string): string[] {
  return [...code.matchAll(/https?:\/\/[^\s"'()<>]+/g)].map((m) => m[0]);
}

/** Does this code load real data: a listed dataset, one of sklearn's built-in sets, or a torchvision set? */
export function loadsRealData(code: string): boolean {
  return urlsIn(code).some((u) => DATASET_URLS.has(u)) || /\bload_\w+\s*\(/.test(code) || /\bdatasets\.(?:MNIST|FashionMNIST|CIFAR10|KMNIST|EMNIST)\s*\(/.test(code);
}
