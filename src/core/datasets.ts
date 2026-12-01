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
  /**
   * The same file by the address GitHub's Raw button gives (…/refs/heads/main/…): what a learner copies when a course
   * has them find the file themselves. Allowed in code like `urls`; never offered to the AI as a second part.
   */
  rawUrls?: string[];
  /** pd.read_csv's sep=, when it isn't a comma. */
  sep?: string;
  rows: string;
  /** Columns the code may use: all are in the file (the check reads its first line). */
  columns: string[];
  /** What a beginner model can predict from it. */
  predict: string;
  /** What's wrong with it, to look at and clean: the part of real data that made-up data hides. */
  messy: string;
  /** Interests it fits, lowercase ("basketball", "video games"): plain code matches a learner's interests to these. */
  topics: string[];
  /** The file has no header row: read it with header=None and these names. */
  names?: string[];
}

const SEABORN = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master";
const TIDY = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data";

export const DATASETS: Dataset[] = [
  {
    id: "premier-league",
    topics: ["football", "soccer", "premier league", "sports", "betting", "epl", "matches"],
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
    id: "la-liga",
    topics: ["football", "soccer", "la liga", "spain", "sports", "betting", "matches"],
    title: "La Liga (Spain) match results, 2023-24 season",
    source: "football-data.co.uk, the same site and columns as its Premier League files",
    urls: ["https://www.football-data.co.uk/mmz4281/2324/SP1.csv"],
    rows: "380 matches",
    columns: ["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG", "FTR", "HS", "AS", "HST", "AST", "AvgH", "AvgD", "AvgA"],
    predict: "FTR, the full-time result (H home win, D draw, A away win)",
    messy: "the same short column names as the Premier League files; shots and goals are only known after the match",
  },
  {
    id: "penguins",
    topics: ["animals", "penguins", "birds", "nature", "antarctica", "biology", "wildlife"],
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
    topics: ["history", "ships", "titanic", "disasters", "survival"],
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
    topics: ["cars", "engines", "fuel", "driving", "vehicles"],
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
    topics: ["jewelry", "diamonds", "shopping", "prices", "luxury"],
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
    topics: ["taxis", "uber", "lyft", "new york", "cities", "travel", "transport", "driving"],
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
    topics: ["restaurants", "food", "tips", "waiters", "eating out", "money"],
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
    topics: ["wine", "chemistry", "drinks", "taste"],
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
    topics: ["music", "spotify", "songs", "genres", "playlists", "dance", "audio"],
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
    topics: ["running", "marathon", "strava", "fitness", "race", "jogging", "sports"],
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
    topics: ["olympics", "sports", "athletes", "medals", "gymnastics", "swimming", "athletics"],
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
    topics: ["health", "insurance", "medicine", "money", "smoking"],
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
    topics: ["health", "medicine", "diabetes", "doctors", "biology"],
    title: "Diabetes in Pima women",
    source: "the US National Institute of Diabetes, from a long study of Pima women in Arizona (all 21 or older)",
    urls: ["https://raw.githubusercontent.com/plotly/datasets/master/diabetes.csv"],
    rawUrls: ["https://raw.githubusercontent.com/plotly/datasets/refs/heads/master/diabetes.csv"],
    rows: "768 women",
    columns: ["Pregnancies", "Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI", "DiabetesPedigreeFunction", "Age", "Outcome"],
    predict: "Outcome, diabetes or not (1 or 0), from glucose, BMI, age and the rest",
    messy:
      "missing values are 0, not empty: a blood pressure or BMI of 0 is impossible (Insulin is 0 in 374 rows, SkinThickness in 227): replace them with NaN, then fill or drop; only 35% have diabetes, so guessing \"no\" every time is already right 65% of the time",
  },
  {
    id: "co2",
    topics: ["climate", "environment", "pollution", "co2", "countries", "global warming"],
    title: "CO2 emissions by country and year",
    source: "Our World in Data, at the University of Oxford",
    urls: ["https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv"],
    rows: "about 56,000 rows: one per country per year, from 1750 (15 MB)",
    columns: ["country", "year", "iso_code", "population", "gdp", "co2", "co2_per_capita", "coal_co2", "oil_co2", "gas_co2"],
    predict: "co2 (a number) from a country's population, gdp and year",
    messy: "most early years have no numbers (NaN); some rows are not countries but groups (Africa, Asia, Europe…) and have no iso_code: drop them or they count twice",
  },
  // Added 2026-11-26 so more interests have data on their own topic. Each was downloaded and looked at by hand.
  {
    id: "steam-games",
    topics: ["video games", "gaming", "games", "steam", "pc games", "game prices"],
    title: "Steam video games (2019)",
    source: "Steam Spy's figures for the Steam store, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-07-30/video_games.csv`],
    rows: "26,688 games",
    columns: ["game", "release_date", "price", "owners", "developer", "publisher", "average_playtime", "median_playtime", "metascore"],
    predict: "owners (how many people own it, as a range like \"20,000 .. 50,000\") from the price, the release date and the playtime",
    messy:
      "owners is text ranges, not numbers, and two in three games are in the lowest one (\"0 .. 20,000\"); price is missing for 3,095; metascore is missing for 89% of games; release_date is text like \"Apr 5, 2016\"; many playtimes are 0",
  },
  {
    id: "steam-players",
    topics: ["video games", "gaming", "games", "steam", "esports", "twitch", "streaming", "counter-strike", "dota"],
    title: "Steam games' player counts, month by month (2012 to 2021)",
    source: "SteamCharts, shared by the TidyTuesday project",
    urls: [`${TIDY}/2021/2021-03-16/games.csv`],
    rows: "83,631 rows: 1,258 games, one row per game per month",
    columns: ["gamename", "year", "month", "avg", "gain", "peak", "avg_peak_perc"],
    predict: "avg (the average number of people playing at once) next month, from the months before",
    messy:
      "month is a word (\"February\"), not a number; avg_peak_perc is text with a % sign, and \"NaN%\" in 156 rows; gain is empty in each game's first month; the newest months come first, so sort by year and month before you look back in time",
  },
  {
    id: "chess",
    topics: ["chess", "board games", "strategy", "lichess", "chess.com", "games"],
    title: "Chess games played on Lichess",
    source: "Lichess, the free chess site, collected on Kaggle and shared by the TidyTuesday project",
    urls: [`${TIDY}/2024/2024-10-01/chess.csv`],
    rows: "20,058 games",
    columns: ["game_id", "rated", "turns", "victory_status", "winner", "time_increment", "white_rating", "black_rating", "moves", "opening_eco", "opening_name", "opening_ply"],
    predict: "winner (white, black or draw) from the two players' ratings and the opening",
    messy:
      "some games are in twice (19,113 different game_ids in 20,058 rows); time_increment is text like \"10+0\" to split into two numbers; moves is one long string; only 5% are draws, so a model can ignore them; a trap: turns and victory_status are known only after the game, so a model that predicts before it may not use them",
  },
  {
    id: "horror-movies",
    topics: ["movies", "films", "horror", "cinema", "scary movies", "netflix"],
    title: "Horror movies on The Movie Database (1950 to 2022)",
    source: "The Movie Database (TMDB), shared by the TidyTuesday project",
    urls: [`${TIDY}/2022/2022-11-01/horror_movies.csv`],
    rows: "32,540 movies (14 MB)",
    columns: ["title", "original_language", "overview", "release_date", "popularity", "vote_count", "vote_average", "budget", "revenue", "runtime", "genre_names"],
    predict: "vote_average (the rating out of 10) from the runtime, the language, the year and the other genres",
    messy:
      "budget is 0 for 27,339 movies and vote_average is 0 for 11,629: 0 means unknown, not zero, so drop them or use vote_count to keep only rated films; overview is missing for 1,286; genre_names holds several genres in one text (\"Comedy, Horror\")",
  },
  {
    id: "movie-profit",
    topics: ["movies", "films", "cinema", "hollywood", "box office", "money"],
    title: "Movie budgets and box office takings",
    source: "The Numbers, a film business website, shared by the TidyTuesday project",
    urls: [`${TIDY}/2018/2018-10-23/movie_profit.csv`],
    rows: "3,401 movies",
    columns: ["release_date", "movie", "production_budget", "domestic_gross", "worldwide_gross", "distributor", "mpaa_rating", "genre"],
    predict: "worldwide_gross (the money it made) from the budget, the genre, the rating and the month it came out",
    messy:
      "a first column with no name (just the row number) to drop; release_date is text like \"12/22/2000\"; mpaa_rating is missing for 137; 36 movies made 0, which is not real; money goes from thousands to billions, so the log of it is easier to predict",
  },
  {
    id: "netflix",
    topics: ["netflix", "tv shows", "tv", "movies", "films", "streaming", "series", "binge"],
    title: "Netflix movies and TV shows (2021)",
    source: "Flixable's list of what is on Netflix, shared by the TidyTuesday project",
    urls: [`${TIDY}/2021/2021-04-20/netflix_titles.csv`],
    rows: "7,787 titles",
    columns: ["type", "title", "director", "cast", "country", "date_added", "release_year", "rating", "duration", "listed_in", "description"],
    predict: "type (Movie or TV Show) from the words in the description, or rating (the age rating) from the genres",
    messy:
      "duration mixes minutes (\"90 min\") and seasons (\"2 Seasons\"); director is missing for 2,389 (almost 1 in 3); country and listed_in hold several values in one text; date_added is text, and 88 of them start with a space",
  },
  {
    id: "nyt-bestsellers",
    topics: ["books", "reading", "novels", "authors", "literature", "bestsellers", "goodreads", "writing"],
    title: "New York Times fiction bestsellers (1931 to 2020)",
    source: "Post45 Data, from the New York Times lists, shared by the TidyTuesday project",
    urls: [`${TIDY}/2022/2022-05-10/nyt_full.tsv`],
    sep: "\t",
    rows: "60,386 rows: one per book per week on the list (7,431 books)",
    columns: ["year", "week", "rank", "title_id", "title", "author"],
    predict: "how many weeks a book stays on the list, from its first rank, its year and how many hits its author had before",
    messy:
      "one row per week, not per book: group by title_id to get one row per book first; titles are in CAPITALS; author is missing for 10; a few authors fill the list (Danielle Steel 957 rows, Stephen King 892)",
  },
  {
    id: "taylor-swift",
    topics: ["taylor swift", "music", "pop", "songs", "swifties", "albums", "spotify"],
    title: "Taylor Swift's album songs, with their Spotify audio features",
    source: "the taylor package by W. Jake Thompson, from Spotify, shared by the TidyTuesday project",
    urls: [`${TIDY}/2023/2023-10-17/taylor_album_songs.csv`],
    rows: "194 songs on 10 albums",
    columns: ["album_name", "album_release", "track_number", "track_name", "danceability", "energy", "loudness", "speechiness", "acousticness", "valence", "tempo", "duration_ms", "explicit", "mode_name"],
    predict: "album_name (which era a song is from) from how it sounds (energy, acousticness, tempo…)",
    messy:
      "3 songs have no audio features (NA); only 194 rows, so the test set is small and the score jumps around between runs; the re-recorded \"Taylor's Version\" albums sound much like the first ones, so they are easy to mix up",
  },
  {
    id: "world-cup",
    topics: ["football", "soccer", "world cup", "fifa", "sports", "matches"],
    title: "FIFA World Cup matches (1930 to 2018)",
    source: "Kaggle's World Cup data, shared by the TidyTuesday project",
    urls: [`${TIDY}/2022/2022-11-29/wcmatches.csv`],
    rows: "900 matches",
    columns: ["year", "country", "city", "stage", "home_team", "away_team", "home_score", "away_score", "outcome", "winning_team", "date"],
    predict: "outcome (H, A or D: the first-named team wins, the second wins, or a draw) from the two teams' past World Cup results",
    messy:
      "\"home\" is just the team named first, not a real home side; winning_team is empty for the 169 draws; a trap: the scores are known only after the match, so a model that predicts before kickoff may use only earlier matches; date is text",
  },
  {
    id: "ramen",
    topics: ["food", "ramen", "noodles", "cooking", "japan", "korea", "snacks", "ratings"],
    title: "Instant ramen ratings",
    source: "The Ramen Rater, who has reviewed thousands of instant noodles, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-06-04/ramen_ratings.csv`],
    rows: "3,180 reviews",
    columns: ["review_number", "brand", "variety", "style", "country", "stars"],
    predict: "stars (0 to 5) from the brand, the style (pack, cup, bowl…), the country and words in the name",
    messy:
      "stars is missing for 14 and style for 2; brand has 456 names and most have only a few reviews; variety is free text, so words in it (\"spicy\", \"chicken\") can become new columns; many get exactly 5 stars",
  },
  {
    id: "chocolate",
    topics: ["chocolate", "food", "sweets", "candy", "desserts", "baking", "cooking", "taste"],
    title: "Chocolate bar ratings",
    source: "the Manhattan Chocolate Society's Flavors of Cacao reviews, shared by the TidyTuesday project",
    urls: [`${TIDY}/2022/2022-01-18/chocolate.csv`],
    rows: "2,530 chocolate bars",
    columns: ["company_manufacturer", "company_location", "review_date", "country_of_bean_origin", "cocoa_percent", "ingredients", "most_memorable_characteristics", "rating"],
    predict: "rating (1 to 4) from the cocoa percent, the ingredients, where the beans grew and the taste words",
    messy:
      "cocoa_percent is text with a % sign (\"70%\"); ingredients is a code like \"3- B,S,C\" (3 ingredients: beans, sugar, cocoa butter) to split into columns; ingredients is missing for 87; most_memorable_characteristics is a few free words",
  },
  {
    id: "coffee",
    topics: ["coffee", "cafes", "drinks", "food", "taste", "farming"],
    title: "Coffee bean quality ratings",
    source: "the Coffee Quality Institute's reviews, collected by James LeDoux and shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-07-07/coffee_ratings.csv`],
    rows: "1,339 coffees",
    columns: ["total_cup_points", "species", "country_of_origin", "variety", "processing_method", "aroma", "flavor", "aftertaste", "acidity", "body", "balance", "moisture", "altitude_mean_meters"],
    predict: "total_cup_points (the quality score) from where and how the coffee was grown",
    messy:
      "a trap: total_cup_points is the sum of the taste scores (aroma, flavor…), so a model may not use them; altitude_mean_meters has impossible values (one is 190,164 m, higher than space), so drop anything above about 5,000; variety is missing for 226; one coffee scores 0",
  },
  {
    id: "fast-food",
    topics: ["food", "fast food", "nutrition", "fitness", "health", "calories", "diet", "mcdonalds", "burgers"],
    title: "Fast food menu items and their nutrition",
    source: "fastfoodnutrition.org, shared by the TidyTuesday project",
    urls: [`${TIDY}/2018/2018-09-04/fastfood_calories.csv`],
    rows: "515 menu items from 8 restaurants",
    columns: ["restaurant", "item", "calories", "total_fat", "sat_fat", "trans_fat", "cholesterol", "sodium", "total_carb", "fiber", "sugar", "protein", "vit_a", "vit_c", "calcium"],
    predict: "restaurant (which chain an item is from) from its nutrition, or calories from the salt, sugar and protein",
    messy:
      "a first column with no name (just the row number) to drop; vit_a, vit_c and calcium are missing for about 2 items in 5; fiber is missing for 12; calories is almost exactly fat x 9 + carbs x 4 + protein x 4, so predicting it from all three is too easy to teach much",
  },
  {
    id: "dog-breeds",
    topics: ["dogs", "pets", "animals", "puppies", "dog breeds"],
    title: "Dog breed traits",
    source: "the American Kennel Club's breed pages, shared by the TidyTuesday project",
    urls: [`${TIDY}/2022/2022-02-01/breed_traits.csv`],
    rows: "195 breeds",
    columns: ["Breed", "Affectionate With Family", "Good With Young Children", "Good With Other Dogs", "Shedding Level", "Coat Grooming Frequency", "Drooling Level", "Coat Type", "Coat Length", "Openness To Strangers", "Playfulness Level", "Trainability Level", "Energy Level", "Barking Level", "Mental Stimulation Needs"],
    predict: "Trainability Level (1 to 5) or Coat Length from the other traits",
    messy:
      "column names have spaces and a slash, so use df[\"Energy Level\"], not df.Energy; the scores should be 1 to 5 but 14 are 0 (unknown); 146 breed names use a non-breaking space (\\xa0) that prints like a space but does not match one; only 195 rows",
  },
  {
    id: "animal-crossing-villagers",
    topics: ["animal crossing", "nintendo", "video games", "gaming", "cozy games", "animals"],
    title: "Animal Crossing: New Horizons villagers",
    source: "VillagerDB, a fan site, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-05-05/villagers.csv`],
    rows: "391 villagers",
    columns: ["name", "gender", "species", "personality", "birthday", "song", "phrase"],
    predict: "personality (lazy, cranky, peppy…) from species, gender and birthday month",
    messy:
      "in the game some personalities belong to one gender only, so look at a table of personality by gender first; birthday is \"month-day\" text to split; song is missing for 11; 35 species and some have only one villager",
  },
  {
    id: "animal-crossing-reviews",
    topics: ["animal crossing", "nintendo", "video games", "gaming", "reviews", "text", "language", "words"],
    title: "Animal Crossing: New Horizons user reviews (text)",
    source: "Metacritic user reviews, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-05-05/user_reviews.tsv`],
    rawUrls: ["https://raw.githubusercontent.com/rfordatascience/tidytuesday/refs/heads/main/data/2020/2020-05-05/user_reviews.tsv"],
    sep: "\t",
    rows: "2,999 reviews",
    columns: ["grade", "user_name", "text", "date"],
    predict: "whether a review is good (grade 5 or more) or bad, from the words in its text",
    messy:
      "1,275 long reviews were cut off and end with the word \"Expand\", which must go before counting words; grades pile up at 0 (1,158) and 10 (752), with few in between; a few reviews are in other languages; 3 texts are in twice",
  },
  {
    id: "squirrels",
    topics: ["animals", "squirrels", "wildlife", "nature", "parks", "new york"],
    title: "Central Park squirrel census (New York, 2018)",
    source: "the Squirrel Census volunteers, through NYC Open Data, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-10-29/nyc_squirrels.csv`],
    rows: "3,023 squirrel sightings",
    columns: ["shift", "date", "age", "primary_fur_color", "location", "running", "chasing", "climbing", "eating", "foraging", "kuks", "quaas", "approaches", "indifferent", "runs_from"],
    predict: "runs_from (does it run from people?) from what it was doing, its age, its colour and the time of day",
    messy:
      "date is a number like 10142018 (month, day and year stuck together); TRUE and FALSE are words; age is missing for 121 and is \"?\" for 4; only 6% approach people, so guessing \"no\" every time already scores well",
  },
  {
    id: "astronauts",
    topics: ["space", "astronauts", "nasa", "rockets", "missions", "spaceflight"],
    title: "Astronauts and their space missions (1961 to 2019)",
    source: "Stavnichuk and Corlett's astronaut database, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-07-14/astronauts.csv`],
    rows: "1,277 rows: one per astronaut per mission (564 people)",
    columns: ["name", "sex", "year_of_birth", "nationality", "military_civilian", "year_of_selection", "mission_number", "total_number_of_missions", "occupation", "year_of_mission", "hours_mission", "total_eva_hrs"],
    predict: "hours_mission (how long the mission lasted) from the year, the country and the job on board",
    messy:
      "one row per mission, so the same person is in many rows: split train and test by person; occupation is spelled many ways (\"pilot\" and \"Pilot\", \"Other (space tourist)\" and \"Space tourist\"); nationality \"U.S.S.R/Russia\" joins two countries",
  },
  {
    id: "meteorites",
    topics: ["space", "meteorites", "asteroids", "astronomy", "rocks", "geology", "science"],
    title: "Meteorites found on Earth",
    source: "NASA's Meteoritical Society data, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-06-11/meteorites.csv`],
    rows: "45,716 meteorites",
    columns: ["name", "name_type", "class", "mass", "fall", "year", "lat", "long"],
    predict: "fall (Fell: someone saw it fall, or Found later) from its mass, class, year and place",
    messy:
      "6,214 are at latitude 0, longitude 0, a spot in the sea: a stand-in for \"unknown\"; lat and long are missing for 7,315 more; mass is missing for 131 and goes from grams to tonnes, so use its log; one year is 2101, in the future; only 2% fell while someone watched",
  },
  {
    id: "ufo-sightings",
    topics: ["ufo", "aliens", "space", "sci-fi", "mystery", "paranormal"],
    title: "UFO sightings reported around the world",
    source: "the National UFO Reporting Center (NUFORC), shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-06-25/ufo_sightings.csv`],
    rows: "80,332 reports (13 MB)",
    columns: ["date_time", "city_area", "state", "country", "ufo_shape", "encounter_length", "described_encounter_length", "description", "latitude", "longitude"],
    predict: "ufo_shape (light, triangle, circle…) from the words in the description, or the hour of the night it was seen",
    messy:
      "description has web codes in it (\"&#44\" for a comma); encounter_length is in seconds and goes from 0 to years, so cap or log it; country is missing for 9,670 and state for 5,797; date_time is text like \"7/4/2010 22:00\"",
  },
  {
    id: "big-mac",
    topics: ["money", "economics", "prices", "fast food", "mcdonalds", "countries", "travel", "currency"],
    title: "The Big Mac index: what a Big Mac costs around the world",
    source: "The Economist's Big Mac index, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-12-22/big-mac.csv`],
    rows: "1,386 rows: 57 countries, 33 dates from 2000 to 2020",
    columns: ["date", "iso_a3", "name", "local_price", "dollar_ex", "dollar_price", "usd_raw", "gdp_dollar"],
    predict: "dollar_price (a Big Mac's price in US dollars) from the country's GDP per person and the year",
    messy:
      "gdp_dollar is missing for 684 rows (all before 2011); the same country is in many rows, so split train and test by year or country; usd_raw is made from dollar_price, so it may not be an input",
  },
  {
    id: "nobel-prizes",
    topics: ["science", "history", "nobel prize", "physics", "chemistry", "medicine", "literature", "peace"],
    title: "Nobel Prize winners (1901 to 2016)",
    source: "the Nobel Prize's own data, through Kaggle, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-05-14/nobel_winners.csv`],
    rows: "969 prizes",
    columns: ["prize_year", "category", "motivation", "prize_share", "laureate_type", "full_name", "birth_date", "birth_country", "gender", "organization_name"],
    predict: "category (Physics, Medicine, Peace…) from the words of the motivation (what the prize was for)",
    messy:
      "motivation is missing for 88 and is wrapped in extra quotes; birth_country uses old names (\"Prussia (Poland)\"); some winners are in twice (Marie Curie); gender is empty for the 30 organizations; prize_share is text like \"1/2\"",
  },
  {
    id: "tour-de-france",
    topics: ["cycling", "bikes", "tour de france", "sports", "racing"],
    title: "Tour de France winners (1903 to 2017)",
    source: "Alastair Rushworth's tdf package, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-04-07/tdf_winners.csv`],
    rows: "106 races",
    columns: ["edition", "start_date", "winner_name", "distance", "time_overall", "time_margin", "stage_wins", "stages_led", "height", "weight", "age", "nationality"],
    predict: "the winner's average speed (distance / time_overall, a column you make) from the year and the distance",
    messy:
      "time_overall and time_margin are missing for 8 races; height and weight are missing for about 40 old winners; nationality starts with a space (\" France\"); only 106 rows, so keep the model small; there was no race in the war years",
  },
  {
    id: "volcanoes",
    topics: ["volcanoes", "geology", "earth", "disasters", "nature", "science"],
    title: "Volcanoes of the world",
    source: "the Smithsonian's Global Volcanism Program, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-05-12/volcano.csv`],
    rows: "958 volcanoes",
    columns: ["volcano_name", "primary_volcano_type", "last_eruption_year", "country", "region", "latitude", "longitude", "elevation", "tectonic_settings", "evidence_category", "major_rock_1", "population_within_10_km"],
    predict: "whether a volcano erupted since 1900 (from last_eruption_year, a column you make) from its type, rock, height and setting",
    messy:
      "last_eruption_year is text: \"Unknown\" for 301 and a minus number for 136 old eruptions (BCE); one type has two spellings (\"Stratovolcano\" and \"Stratovolcano(es)\"); empty rock columns hold a space, not nothing",
  },
  {
    id: "super-bowl-ads",
    topics: ["ads", "advertising", "marketing", "youtube", "super bowl", "nfl", "commercials"],
    title: "Super Bowl ads and their YouTube views",
    source: "FiveThirtyEight's study of Super Bowl ads, with YouTube's numbers, shared by the TidyTuesday project",
    urls: [`${TIDY}/2021/2021-03-02/youtube.csv`],
    rows: "247 ads from 10 brands (2000 to 2020)",
    columns: ["year", "brand", "funny", "show_product_quickly", "patriotic", "celebrity", "danger", "animals", "use_sex", "view_count", "like_count", "comment_count"],
    predict: "view_count (its YouTube views) from what is in the ad (funny, animals, a celebrity…)",
    messy:
      "view_count is missing for 16 and goes from 10 to 176 million, so predict its log; like_count is missing for 22; TRUE and FALSE are words; only 247 ads",
  },
  {
    id: "nfl-attendance",
    topics: ["american football", "nfl", "football", "sports", "stadiums", "fans"],
    title: "NFL game attendance (2000 to 2019)",
    source: "Pro Football Reference, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-02-04/attendance.csv`],
    rows: "10,846 rows: one per team per week",
    columns: ["team", "team_name", "year", "total", "home", "away", "week", "weekly_attendance"],
    predict: "weekly_attendance (how many fans came) from the team, the year and the week",
    messy:
      "weekly_attendance is missing for 638 rows (the weeks a team had no game); team \"New York\" is two teams (Giants and Jets), so use team and team_name together; total, home and away are season totals repeated on every row of that season, so they give the answer away",
  },
  {
    id: "billboard-songs",
    topics: ["music", "songs", "billboard", "charts", "pop", "hip hop", "rap", "spotify", "hits"],
    title: "Billboard Hot 100 songs, with their Spotify audio features",
    source: "Billboard's charts and Spotify, collected by Sean Miller and shared by the TidyTuesday project",
    urls: [`${TIDY}/2021/2021-09-14/audio_features.csv`],
    rows: "29,503 songs (10 MB)",
    columns: ["song_id", "performer", "song", "spotify_genre", "spotify_track_explicit", "danceability", "energy", "key", "loudness", "mode", "speechiness", "acousticness", "instrumentalness", "liveness", "valence", "tempo", "spotify_track_popularity"],
    predict: "spotify_track_popularity (0 to 100) or spotify_track_explicit from how the song sounds",
    messy:
      "5,169 songs have no audio features (NA); spotify_genre is a list written as text (\"['pop', 'dance pop']\") and is an empty list \"[]\" for 2,557; TRUE and FALSE are words; some songs are in twice",
  },
  {
    id: "pizza",
    topics: ["pizza", "food", "restaurants", "new york", "reviews", "eating out"],
    title: "Pizza places rated by Barstool's Dave Portnoy and his fans",
    source: "Barstool Sports' One Bite reviews, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-10-01/pizza_barstool.csv`],
    rows: "463 pizza places",
    columns: ["name", "city", "price_level", "provider_rating", "provider_review_count", "review_stats_community_average_score", "review_stats_community_count", "review_stats_critic_average_score", "review_stats_dave_average_score"],
    predict: "review_stats_dave_average_score (Dave's score out of 10) from the fans' score, the price and the city",
    messy:
      "a score of 0 means nobody reviewed it: the critic score is 0 for 401 places and the community score for 41, so turn those 0s into NaN; the column names are very long, so rename them first; over half the places are in New York",
  },
  {
    id: "ikea",
    topics: ["furniture", "ikea", "design", "interior design", "home", "shopping", "prices"],
    title: "IKEA furniture (Saudi Arabia store, 2020)",
    source: "IKEA's Saudi Arabian website, collected on Kaggle and shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-11-03/ikea.csv`],
    rows: "3,694 items",
    columns: ["item_id", "name", "category", "price", "old_price", "sellable_online", "other_colors", "short_description", "designer", "depth", "height", "width"],
    predict: "price from the category, the size (depth, height, width) and the designer",
    messy:
      "prices are in Saudi riyals; old_price is text (\"SR 1,385\" or \"No old price\"); depth is missing for 1,463, height for 988, width for 589; the same item is in more than one category (2,962 item_ids in 3,694 rows); 142 designer cells hold product text, not a name; a first column with no name to drop",
  },
  {
    id: "himalaya",
    topics: ["mountains", "climbing", "hiking", "everest", "himalaya", "adventure", "outdoors", "mountaineering"],
    title: "Himalayan climbing expeditions: every climber (1905 to 2019)",
    source: "The Himalayan Database, started by journalist Elizabeth Hawley, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-09-22/members.csv`],
    rows: "76,519 climbers (9 MB)",
    columns: ["expedition_id", "peak_name", "year", "season", "sex", "age", "citizenship", "expedition_role", "hired", "success", "solo", "oxygen_used", "died"],
    predict: "success (reached the top) from the peak, season, year, age and whether they used oxygen",
    messy:
      "age is missing for 3,497; TRUE and FALSE are words; expedition_role has 525 spellings; climbers on one expedition share a fate, so split train and test by expedition_id; only 1.4% died, so for that question a model saying \"no\" every time is right 98.6% of the time",
  },
  {
    id: "space-launches",
    topics: ["space", "rockets", "spacex", "nasa", "launches", "engineering"],
    title: "Space launches (1957 to 2018)",
    source: "Jonathan McDowell's launch records, shared by the TidyTuesday project",
    urls: [`${TIDY}/2019/2019-01-15/launches.csv`],
    rows: "5,726 launches",
    columns: ["launch_date", "launch_year", "type", "mission", "agency", "state_code", "category", "agency_type"],
    predict: "category (O: it reached orbit, F: it failed) from the year, the country, the rocket and the kind of agency",
    messy:
      "only 6% failed, so guessing \"worked\" every time is already 94% right; agency is empty for 2,444 (most Soviet launches); state_code SU (Soviet Union) and RU (Russia) are the same programme; type has 366 rocket names; launch_date is missing for 13",
  },
  {
    id: "college-salaries",
    topics: ["college", "university", "careers", "jobs", "money", "school", "salary"],
    title: "What graduates earn, by US college",
    source: "PayScale's salary report, shared by the TidyTuesday project",
    urls: [`${TIDY}/2020/2020-03-10/salary_potential.csv`],
    rows: "935 colleges",
    columns: ["rank", "name", "state_name", "early_career_pay", "mid_career_pay", "make_world_better_percent", "stem_percent"],
    predict: "mid_career_pay from the early career pay, the share of science and tech students and the state",
    messy:
      "make_world_better_percent is missing for 33; rank is only within each state, not across the country; one college is in twice (Fairleigh Dickinson); early and mid pay are close cousins, so try it with and without early_career_pay",
  },
  {
    id: "tornadoes",
    topics: ["weather", "storms", "tornadoes", "disasters", "climate", "nature"],
    title: "US tornadoes (1950 to 2022)",
    source: "NOAA's Storm Prediction Center, shared by the TidyTuesday project",
    urls: [`${TIDY}/2023/2023-05-16/tornados.csv`],
    rows: "68,693 tornadoes (9 MB)",
    columns: ["yr", "mo", "dy", "date", "time", "st", "mag", "inj", "fat", "loss", "slat", "slon", "len", "wid"],
    predict: "mag (strength, 0 to 5) from the length and width of its path, the state and the month",
    messy:
      "mag is missing for 756; loss (damage) is missing for 27,170; len is in miles but wid is in yards; strong tornadoes are rare (59 of strength 5), so look at the scores for each strength, not only the total",
  },
  {
    id: "pokemon",
    topics: ["pokemon", "video games", "gaming", "nintendo", "anime", "cards", "games"],
    title: "Pokémon and their battle stats (generations 1 to 9)",
    source: "Len Greski's Pokémon data on GitHub, from Bulbapedia",
    urls: ["https://raw.githubusercontent.com/lgreski/pokemonData/master/Pokemon.csv"],
    rows: "1,215 Pokémon and forms",
    columns: ["ID", "Name", "Form", "Type1", "Type2", "Total", "HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed", "Generation"],
    predict: "Type1 (Water, Fire, Grass…) from the six battle stats",
    messy:
      "a trap: Total is the sum of the six stats, so it adds nothing new; Type2 is empty for 546; the same ID is in several rows for different forms (Mega, regional), so the same Pokémon can land in train and test; 18 types and some are rare; two column names have a dot and a space (\"Sp. Atk\")",
  },
  {
    id: "candy",
    topics: ["candy", "sweets", "chocolate", "snacks", "halloween", "food"],
    title: "Halloween candy face-offs",
    source: "FiveThirtyEight's Ultimate Halloween Candy Power Ranking",
    urls: ["https://raw.githubusercontent.com/fivethirtyeight/data/master/candy-power-ranking/candy-data.csv"],
    rows: "85 candies",
    columns: ["competitorname", "chocolate", "fruity", "caramel", "peanutyalmondy", "nougat", "crispedricewafer", "hard", "bar", "pluribus", "sugarpercent", "pricepercent", "winpercent"],
    predict: "winpercent (how often people picked it over another candy) from what is in it",
    messy:
      "only 85 rows, so the test score jumps around: try cross-validation; sugarpercent and pricepercent are ranks from 0 to 1, not real percents; two rows are coins, not candy (\"One dime\", \"One quarter\"): drop them",
  },
  {
    id: "college-majors",
    topics: ["college", "university", "careers", "jobs", "majors", "school", "salary", "students"],
    title: "College majors and what their graduates earn (US)",
    source: "FiveThirtyEight, from the American Community Survey",
    urls: ["https://raw.githubusercontent.com/fivethirtyeight/data/master/college-majors/recent-grads.csv"],
    rows: "173 majors",
    columns: ["Major", "Major_category", "Total", "Men", "Women", "ShareWomen", "Sample_size", "Employed", "Unemployment_rate", "Median", "P25th", "P75th", "College_jobs", "Low_wage_jobs"],
    predict: "Median (the typical salary) from the major's category, the share of women and the unemployment rate",
    messy:
      "Total, Men, Women and ShareWomen are missing for one major; some medians rest on very few people (look at Sample_size); P25th and P75th are close cousins of Median, so they give the answer away; Major is in CAPITALS",
  },
  {
    id: "dc",
    topics: ["dc", "dc comics", "superheroes", "comics", "batman", "superman", "heroes"],
    title: "DC comic characters",
    source: "FiveThirtyEight, from the DC Wikia fan site (the same study as the Marvel list)",
    urls: ["https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/dc-wikia-data.csv"],
    rows: "6,896 characters",
    columns: ["name", "ID", "ALIGN", "EYE", "HAIR", "SEX", "ALIVE", "APPEARANCES", "YEAR"],
    predict: "ALIGN (good, bad or neutral) from sex, eyes, hair, appearances and the year they first appeared",
    messy: "the same columns as the Marvel file, but the year is YEAR in capitals; good and bad are about half and half",
  },
  {
    id: "marvel",
    topics: ["marvel", "superheroes", "comics", "avengers", "spider-man", "movies", "heroes"],
    title: "Marvel comic characters",
    source: "FiveThirtyEight, from the Marvel Wikia fan site",
    urls: ["https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/marvel-wikia-data.csv"],
    rows: "16,376 characters",
    columns: ["name", "ID", "ALIGN", "EYE", "HAIR", "SEX", "ALIVE", "APPEARANCES", "Year"],
    predict: "ALIGN (good, bad or neutral) from sex, eyes, hair, appearances and the year they first appeared",
    messy:
      "unknown values are empty text, not NaN (EYE is empty for 9,767, ALIGN for 2,812); every value ends in \"Characters\" (\"Good Characters\"); APPEARANCES is missing for 1,096 and Year for 815; bad characters outnumber good ones",
  },
  {
    id: "nba-players",
    topics: ["basketball", "nba", "sports", "players", "lebron", "fantasy sports"],
    title: "NBA players' seasons, rated by FiveThirtyEight's RAPTOR (2014 to 2022)",
    source: "FiveThirtyEight's RAPTOR player ratings, from NBA play-by-play data",
    urls: ["https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-raptor/modern_RAPTOR_by_player.csv"],
    rows: "4,685 rows: one per player per season (1,322 players)",
    columns: ["player_name", "player_id", "season", "poss", "mp", "raptor_offense", "raptor_defense", "raptor_total", "war_total", "pace_impact"],
    predict: "next season's war_total (wins a player adds) from this season's numbers (a column you make with shift)",
    messy:
      "one row per player per season, so split train and test by player or by season, never at random; a trap: war_total is made from raptor_total and minutes, so this season's raptor_total gives this season's answer away; players with few minutes have wild ratings, so drop rows with small mp",
  },
  {
    id: "fandango",
    topics: ["movies", "films", "reviews", "ratings", "rotten tomatoes", "imdb", "cinema"],
    title: "Movie ratings on five websites (2015)",
    source: "FiveThirtyEight's study of Fandango's movie ratings",
    urls: ["https://raw.githubusercontent.com/fivethirtyeight/data/master/fandango/fandango_score_comparison.csv"],
    rows: "146 movies",
    columns: ["FILM", "RottenTomatoes", "RottenTomatoes_User", "Metacritic", "Metacritic_User", "IMDB", "Fandango_Stars", "Fandango_Ratingvalue", "IMDB_user_vote_count", "Fandango_votes"],
    predict: "IMDB (the IMDb rating) from the other sites' scores",
    messy:
      "every site uses a different scale (0 to 100, 0 to 10, 0 to 5 stars), so scale them before comparing; Fandango_Stars is always rounded up from Fandango_Ratingvalue (the finding that made this data famous); only 146 rows; the year is inside FILM (\"Ant-Man (2015)\")",
  },
  {
    id: "california-housing",
    topics: ["houses", "real estate", "homes", "california", "housing", "property", "architecture"],
    title: "California house prices (1990 census)",
    source: "the 1990 US census, from Aurélien Géron's book Hands-On Machine Learning",
    urls: ["https://raw.githubusercontent.com/ageron/handson-ml2/master/datasets/housing/housing.csv"],
    rows: "20,640 neighbourhoods",
    columns: ["longitude", "latitude", "housing_median_age", "total_rooms", "total_bedrooms", "population", "households", "median_income", "median_house_value", "ocean_proximity"],
    predict: "median_house_value from the income, the rooms, the place and how near the ocean it is",
    messy:
      "total_bedrooms is missing for 207; median_house_value stops at 500,001 (965 rows sit there), so the model can't learn above it; median_income is in tens of thousands of dollars; total_rooms is for the whole area, so divide by households to get rooms per home",
  },
  {
    id: "seattle-weather",
    topics: ["weather", "rain", "climate", "seattle", "forecast", "meteorology"],
    title: "Seattle's daily weather (2012 to 2015)",
    source: "NOAA weather records, from the Vega datasets",
    urls: ["https://raw.githubusercontent.com/vega/vega-datasets/main/data/seattle-weather.csv"],
    rows: "1,461 days",
    columns: ["date", "precipitation", "temp_max", "temp_min", "wind"],
    predict: "tomorrow's temp_max from today's weather (a column you make with shift)",
    messy:
      "date is text, so turn it into a date and add the month; the days are in order, so split train and test by date, not at random, or the model peeks at tomorrow; temperatures in winter and summer differ a lot, so a baseline of \"same as today\" is hard to beat",
  },
  {
    id: "energy",
    topics: ["energy", "electricity", "solar", "wind power", "renewable", "climate", "environment", "countries"],
    title: "Energy use and electricity by country and year",
    source: "Our World in Data, at the University of Oxford",
    urls: ["https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"],
    rows: "about 23,000 rows: one per country per year, from 1900 (9 MB, 130 columns)",
    columns: ["country", "year", "iso_code", "population", "gdp", "energy_per_capita", "renewables_share_energy", "renewables_share_elec", "fossil_share_energy", "solar_electricity", "wind_electricity", "coal_share_elec", "electricity_demand"],
    predict: "renewables_share_elec (the share of electricity from wind, sun and water) from the year, GDP and energy use per person",
    messy:
      "130 columns, so keep only the few you need; most early years are empty (NaN); some rows are groups, not countries (\"World\", \"OPEC (EI)\") and have no iso_code: drop them or they count twice; the same country is in many rows, so split by country",
  },
  {
    id: "exoplanets",
    topics: ["space", "planets", "astronomy", "exoplanets", "nasa", "stars", "telescopes"],
    title: "Planets found around other stars (to 2014)",
    source: "NASA's Exoplanet Archive, from the seaborn library's datasets",
    urls: [`${SEABORN}/planets.csv`],
    rows: "1,035 planets",
    columns: ["method", "number", "orbital_period", "mass", "distance", "year"],
    predict: "method (how it was found: Radial Velocity, Transit…) from the orbit, the distance and the year",
    messy:
      "mass is missing for half (522); distance is missing for 227 and orbital_period for 43; orbital_period goes from hours to thousands of years, so use its log; two methods are almost all the rows, and the other 8 are rare",
  },
  {
    id: "iris",
    topics: ["flowers", "plants", "gardening", "botany", "nature", "biology"],
    title: "Iris flowers",
    source: "the botanist Edgar Anderson, who measured them in 1935, from the seaborn library's datasets",
    urls: [`${SEABORN}/iris.csv`],
    rows: "150 flowers",
    columns: ["sepal_length", "sepal_width", "petal_length", "petal_width", "species"],
    predict: "species (setosa, versicolor or virginica) from the four measurements",
    messy:
      "almost nothing is wrong, which is the lesson: real data is rarely this clean; only 150 rows, so the test score jumps around; setosa is easy and the other two overlap, so look at the confusion matrix",
  },
  {
    id: "apple-stock",
    topics: ["stocks", "investing", "money", "finance", "apple stock", "aapl", "stock market", "trading"],
    title: "Apple's share price, day by day (2015 to 2017)",
    source: "Yahoo Finance, from the plotly library's datasets",
    urls: ["https://raw.githubusercontent.com/plotly/datasets/master/finance-charts-apple.csv"],
    rows: "506 trading days",
    columns: ["Date", "AAPL.Open", "AAPL.High", "AAPL.Low", "AAPL.Close", "AAPL.Volume"],
    predict: "whether tomorrow's close is higher than today's (a column you make with shift) from the last few days",
    messy:
      "a trap: tomorrow's price is not in today's row, and a random split lets the model peek at the future: split by date; the honest result is that it is very hard to beat a coin flip",
  },
  {
    id: "gapminder",
    topics: ["countries", "world", "geography", "health", "life expectancy", "travel", "economics"],
    title: "Life expectancy and wealth by country (1952 to 2007)",
    source: "Gapminder, the foundation started by Hans Rosling, from the plotly library's datasets",
    urls: ["https://raw.githubusercontent.com/plotly/datasets/master/gapminderDataFiveYear.csv"],
    rows: "1,704 rows: 142 countries, every 5 years",
    columns: ["country", "year", "pop", "continent", "lifeExp", "gdpPercap"],
    predict: "lifeExp (how long people live) from the wealth per person, the continent and the year",
    messy:
      "clean, but each country is in 12 rows, so split by country or the model has seen it already; gdpPercap goes from hundreds to over 100,000, so its log works much better; a few years drop sharply (wars, famines) and stand out on a chart",
  },
  {
    id: "earthquakes",
    topics: ["earthquakes", "geology", "disasters", "earth", "maps", "science"],
    title: "Earthquakes in the last 30 days (live)",
    source: "the US Geological Survey (USGS), which updates the file every few minutes",
    urls: ["https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.csv"],
    rows: "about 9,000 to 10,000 events (it changes every day)",
    columns: ["time", "latitude", "longitude", "depth", "mag", "magType", "nst", "gap", "rms", "net", "place", "type"],
    predict: "mag (the strength) from the depth and the place, or type (earthquake, quarry blast, explosion) from the depth and the time of day",
    messy:
      "not every row is an earthquake: a few hundred are quarry blasts, explosions or ice quakes; the file changes every few minutes, so numbers differ from one day to the next and from a friend's; mag is missing for 1 or 2; magType mixes ways of measuring",
  },
  {
    id: "sms-spam",
    topics: ["texting", "messages", "phone", "spam", "text", "language", "chat", "whatsapp", "sms", "email"],
    title: "Text messages, spam or not (text)",
    source: "the SMS Spam Collection from the UCI Machine Learning Repository, from Kevin Markham's tutorial on GitHub",
    urls: ["https://raw.githubusercontent.com/justmarkham/pycon-2016-tutorial/master/data/sms.tsv"],
    rawUrls: ["https://raw.githubusercontent.com/justmarkham/pycon-2016-tutorial/refs/heads/master/data/sms.tsv"],
    sep: "\t",
    names: ["label", "message"],
    rows: "5,574 text messages",
    columns: ["label", "message"],
    predict: "label (spam or ham, a normal message) from the words in the message",
    messy:
      "the file has no header row, so read it with header=None and names=[\"label\", \"message\"]; only 13% are spam, so guessing \"ham\" every time is already 87% right; messages use text speak (\"u\", \"2nite\") and HTML codes (\"&lt;\" in 240 of them); 403 messages are in twice",
  },
  {
    id: "youtube-spam",
    topics: ["youtube", "comments", "spam", "text", "video", "music", "social media"],
    title: "YouTube comments, spam or not (text)",
    source: "the YouTube Spam Collection (UCI Machine Learning Repository): comments on 5 music videos (Psy, Katy Perry, LMFAO, Eminem, Shakira), all 5 in one file from Christoph Molnar's Interpretable Machine Learning book on GitHub",
    urls: ["https://raw.githubusercontent.com/christophM/interpretable-ml-book/master/data/TubeSpam.csv"],
    rawUrls: ["https://raw.githubusercontent.com/christophM/interpretable-ml-book/refs/heads/master/data/TubeSpam.csv"],
    rows: "1,956 comments",
    columns: ["COMMENT_ID", "AUTHOR", "DATE", "CONTENT", "CLASS"],
    predict: "CLASS (1 spam, 0 not) from the words in CONTENT",
    messy:
      "about half are spam (1,005 of 1,956), unlike text messages; spam here asks you to subscribe or visit a channel, not to call or claim a prize; 2 comments are empty (CONTENT is missing): drop them; some comments end with an invisible character (\\ufeff)",
  },
];

/** Every URL a plan may load, word for word. */
export const DATASET_URLS: ReadonlySet<string> = new Set(DATASETS.flatMap((d) => [...d.urls, ...(d.rawUrls ?? [])]));

/** The pandas line that loads one of its files, word for word. */
export function readCsv(d: Dataset, url: string): string {
  const sep = d.sep === "\t" ? ', sep="\\t"' : d.sep ? `, sep="${d.sep}"` : "";
  const names = d.names ? `, header=None, names=[${d.names.map((n) => `"${n}"`).join(", ")}]` : "";
  return `pd.read_csv("${url}"${sep}${names})`;
}

/** The list as the AI sees it, for the plan (full) or the ideas (short). `list` narrows it. */
export function datasetMenu(full: boolean, list: Dataset[] = DATASETS): string {
  return list.map((d) => {
    if (!full) return `- ${d.title}: ${d.rows}. Predict ${d.predict}.`;
    const load = d.urls.map((u) => readCsv(d, u)).join(" and ");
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

// Matching a learner's interests to the list, in plain code, before any AI call: the AI only sees what fits.

/** Lowercase words, with a plural "s" taken off, so "Dogs" meets "dog" and "video games" meets "video game". */
function words(text: string): string[] {
  return (text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9][a-z0-9'.+-]*/g) ?? []).map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/** How well one dataset fits these interests: each of its topics found whole in them ("video games", not just "video"
 *  or "apple" from "apple pie") counts, a longer topic more. */
export function topicScore(d: Pick<Dataset, "topics">, interests: string[]): number {
  const text = ` ${interests.map((i) => words(i).join(" ")).join(" ; ")} `;
  let score = 0;
  for (const t of d.topics) {
    const tw = words(t);
    if (text.includes(` ${tw.join(" ")} `)) score += tw.length > 1 ? 3 : 2;
  }
  return score;
}

/** The datasets whose topics fit these interests, best first. Empty when none fits. Each interest gets its own best
 *  fit in turn, so one with many datasets (video games) can't crowd out another (basketball). */
export function matchDatasets(interests: string[], max = 8): Dataset[] {
  const ranked = (i: string[]) =>
    DATASETS.map((d) => ({ d, s: topicScore(d, i) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.d);
  const each = interests.map((i) => ranked([i]));
  const out: Dataset[] = [];
  for (let k = 0; out.length < max && each.some((l) => l.length > k); k++) {
    for (const l of each) if (l[k] && !out.includes(l[k]!) && out.length < max) out.push(l[k]!);
  }
  // Interests split across entries ("real", "estate") still count together.
  for (const d of ranked(interests)) if (!out.includes(d) && out.length < max) out.push(d);
  return out;
}

/** torchvision's picture sets, which plans may use besides the list, and the interests they fit. */
export const PICTURE_SETS = [
  { name: "FashionMNIST (70,000 small photos of clothes and shoes)", topics: ["fashion", "clothes", "clothing", "shoes", "style", "outfits", "sneakers"] },
  { name: "CIFAR10 (60,000 small photos: planes, cars, birds, cats, dogs, horses, ships…)", topics: ["photos", "photography", "pictures", "images", "camera", "cats", "planes"] },
  { name: "MNIST (70,000 handwritten digits)", topics: ["handwriting", "drawing", "digits", "numbers"] },
];

/** The picture sets that fit these interests. */
export function matchPictures(interests: string[]): string[] {
  return PICTURE_SETS.filter((p) => topicScore(p, interests) > 0).map((p) => p.name);
}
