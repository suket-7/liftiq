import type { Nutrients } from "../models";
import { MORE_FOODS } from "./foodsMore";

/**
 * Starter Indian food database. Values are per 100 g as eaten (cooked dishes
 * assume typical home recipes), approximated from IFCT 2017 (NIN) and USDA.
 * Home recipes vary a lot - treat these as reasonable estimates and replace
 * with verified IFCT data before launch.
 *
 * Nutrient order: kcal, protein g, carbs g, fat g, fiber g, iron mg, calcium mg,
 * B12 µg, vitamin D µg, sodium mg, potassium mg, magnesium mg, zinc mg
 */
type N = [number, number, number, number, number, number, number, number, number, number, number, number, number];
export type FoodRow = [name: string, aliases: string, category: string, diet: "veg" | "egg" | "nonveg", jain: boolean, n: N, servings: [string, number][]];

const KATORI: [string, number] = ["1 katori", 150];

const rows: FoodRow[] = [
  // Breads & grains
  ["Roti / Chapati", "phulka,wheat roti,chapathi", "Breads & grains", "veg", true, [290, 9, 50, 6, 7, 2.7, 30, 0, 0, 5, 250, 80, 1.8], [["1 roti", 40]]],
  ["Plain Paratha", "parantha,parotta", "Breads & grains", "veg", true, [326, 7, 45, 13, 5, 2.3, 30, 0, 0, 300, 200, 60, 1.4], [["1 paratha", 80]]],
  ["Aloo Paratha", "potato paratha", "Breads & grains", "veg", false, [260, 5.5, 36, 10.5, 4, 1.8, 25, 0, 0, 350, 300, 45, 1], [["1 paratha", 120]]],
  ["White Rice (cooked)", "chawal,steamed rice,plain rice", "Breads & grains", "veg", true, [130, 2.7, 28, 0.3, 0.4, 0.2, 10, 0, 0, 1, 35, 12, 0.5], [KATORI, ["1 plate", 250]]],
  ["Brown Rice (cooked)", "", "Breads & grains", "veg", true, [123, 2.7, 25.6, 1, 1.6, 0.6, 10, 0, 0, 4, 86, 39, 0.7], [KATORI]],
  ["Jeera Rice", "cumin rice", "Breads & grains", "veg", true, [165, 3, 28, 4.5, 0.6, 0.4, 15, 0, 0, 250, 50, 15, 0.5], [KATORI, ["1 plate", 250]]],
  ["Veg Biryani", "vegetable biryani,veg pulao,pulav", "Breads & grains", "veg", false, [170, 4, 26, 5.5, 1.5, 0.8, 25, 0, 0, 380, 120, 20, 0.6], [["1 plate", 300], KATORI]],
  ["Chicken Biryani", "biriyani", "Breads & grains", "nonveg", false, [190, 9, 22, 7, 1, 0.9, 20, 0.2, 0.1, 420, 160, 20, 1.1], [["1 plate", 350], KATORI]],
  ["Khichdi", "khichri,dal khichdi", "Breads & grains", "veg", true, [120, 4.5, 19, 3, 2.5, 1, 20, 0, 0, 250, 150, 25, 0.6], [["1 katori", 200]]],
  ["Poha", "aval,chivda poha", "Breads & grains", "veg", false, [180, 3.5, 30, 5.5, 1.5, 2.5, 15, 0, 0, 300, 90, 25, 0.6], [["1 plate", 200]]],
  ["Upma", "rava upma,suji upma", "Breads & grains", "veg", false, [165, 4, 24, 6, 1.5, 0.9, 20, 0, 0, 330, 90, 20, 0.5], [["1 plate", 200]]],
  ["Idli", "idly", "South Indian", "veg", true, [130, 4, 27, 0.5, 1.2, 0.8, 15, 0, 0, 250, 60, 18, 0.5], [["1 idli", 40]]],
  ["Plain Dosa", "dosai,sada dosa", "South Indian", "veg", true, [170, 4, 28, 4.5, 1, 0.8, 15, 0, 0, 300, 70, 20, 0.6], [["1 dosa", 80]]],
  ["Masala Dosa", "", "South Indian", "veg", false, [190, 4, 28, 7, 2, 0.9, 20, 0, 0, 350, 200, 22, 0.6], [["1 dosa", 175]]],
  ["Sambar", "sambhar", "South Indian", "veg", false, [65, 3, 9, 2, 2.5, 0.9, 25, 0, 0, 300, 200, 20, 0.4], [KATORI]],
  ["Oats (dry)", "rolled oats,oatmeal", "Breads & grains", "veg", true, [389, 16.9, 66, 6.9, 10.6, 4.7, 54, 0, 0, 2, 429, 177, 4], [["1 serving", 40]]],
  ["White Bread", "bread slice,sandwich bread", "Breads & grains", "veg", true, [265, 9, 49, 3.2, 2.7, 3.6, 90, 0, 0, 490, 115, 23, 0.8], [["1 slice", 25]]],
  ["Brown Bread", "whole wheat bread,atta bread", "Breads & grains", "veg", true, [250, 10, 43, 3.5, 6, 2.5, 100, 0, 0, 450, 250, 75, 1.8], [["1 slice", 28]]],
  ["Maggi Noodles (prepared)", "instant noodles", "Snacks", "veg", false, [125, 2.8, 17, 5, 1, 0.8, 10, 0, 0, 450, 50, 10, 0.2], [["1 pack", 250]]],

  // Dals & legumes
  ["Toor Dal (cooked)", "arhar dal,tuvar dal,dal fry,dal tadka", "Dals & legumes", "veg", true, [120, 6.5, 17, 3, 4, 1.5, 25, 0, 0, 280, 300, 35, 0.8], [KATORI]],
  ["Moong Dal (cooked)", "yellow dal,mung dal", "Dals & legumes", "veg", true, [105, 7, 15, 2.5, 4, 1.4, 25, 0, 0, 250, 266, 40, 0.8], [KATORI]],
  ["Masoor Dal (cooked)", "red lentil dal", "Dals & legumes", "veg", false, [125, 8.5, 18, 3, 5, 3, 20, 0, 0, 250, 340, 35, 1.2], [KATORI]],
  ["Dal Makhani", "maa ki dal,kali dal", "Dals & legumes", "veg", false, [160, 6.5, 15, 8.5, 4.5, 1.8, 45, 0, 0, 350, 300, 40, 1], [KATORI]],
  ["Chole / Chana Masala", "chickpea curry,chhole", "Dals & legumes", "veg", false, [150, 7, 20, 5, 6, 2.2, 45, 0, 0, 350, 280, 45, 1.3], [KATORI]],
  ["Rajma", "kidney bean curry,rajma masala", "Dals & legumes", "veg", false, [135, 7, 18, 4, 6, 2, 35, 0, 0, 320, 380, 45, 0.9], [KATORI]],
  ["Boiled Chickpeas", "kabuli chana,chana", "Dals & legumes", "veg", true, [164, 8.9, 27, 2.6, 7.6, 2.9, 49, 0, 0, 7, 291, 48, 1.5], [KATORI]],
  ["Moong Sprouts", "sprouts,sprouted moong", "Dals & legumes", "veg", true, [30, 3, 6, 0.2, 1.8, 0.9, 13, 0, 0, 6, 149, 21, 0.4], [["1 katori", 100]]],
  ["Soya Chunks (dry)", "nutrela,soy chunks,meal maker", "Dals & legumes", "veg", true, [345, 52, 33, 0.5, 13, 10, 240, 0, 0, 10, 2000, 290, 4.5], [["1 serving", 30]]],
  ["Roasted Chana", "bhuna chana,roasted gram", "Dals & legumes", "veg", true, [370, 20, 58, 5.5, 17, 5, 60, 0, 0, 25, 800, 140, 3], [["1 handful", 30]]],

  // Dairy & veg protein
  ["Paneer", "cottage cheese", "Dairy", "veg", true, [265, 18.3, 1.2, 20.8, 0, 0.2, 480, 0.8, 0.1, 20, 100, 25, 2.7], [["100 g", 100], ["1 cube", 25]]],
  ["Paneer (low fat)", "low fat paneer,skim paneer", "Dairy", "veg", true, [190, 24, 3, 9, 0, 0.2, 500, 0.8, 0, 30, 110, 25, 2.8], [["100 g", 100], ["1 cube", 25]]],
  ["Tofu (firm)", "soy paneer", "Dairy", "veg", true, [144, 15.8, 2.8, 8.7, 2.3, 2.7, 350, 0, 0, 14, 237, 58, 1.6], [["100 g", 100]]],
  ["Curd / Dahi", "yogurt,dahi", "Dairy", "veg", true, [61, 3.5, 4.7, 3.3, 0, 0.1, 121, 0.37, 0.1, 46, 155, 12, 0.6], [KATORI]],
  ["Greek Yogurt (plain)", "hung curd", "Dairy", "veg", true, [73, 10, 4, 2, 0, 0.1, 110, 0.75, 0, 36, 141, 11, 0.5], [["1 cup", 170], ["100 g", 100]]],
  ["Milk (toned)", "doodh,toned milk", "Dairy", "veg", true, [58, 3.1, 4.7, 3, 0, 0.1, 120, 0.45, 0.1, 45, 150, 11, 0.4], [["1 glass", 250], ["1 cup", 150]]],
  ["Milk (full cream)", "whole milk", "Dairy", "veg", true, [67, 3.2, 4.8, 4, 0, 0.1, 120, 0.45, 0.1, 45, 150, 11, 0.4], [["1 glass", 250], ["1 cup", 150]]],
  ["Buttermilk / Chaas", "chhaas,mattha", "Dairy", "veg", true, [25, 1.5, 2, 1, 0, 0.1, 60, 0.2, 0, 200, 75, 6, 0.2], [["1 glass", 250]]],
  ["Sweet Lassi", "lassi", "Dairy", "veg", true, [100, 3, 15, 3, 0, 0.1, 110, 0.3, 0, 45, 140, 11, 0.5], [["1 glass", 250]]],
  ["Whey Protein", "protein powder,whey", "Supplements", "veg", true, [400, 78, 8, 6, 0, 1, 400, 0, 0, 200, 500, 80, 2], [["1 scoop", 32]]],
  ["Cheese Slice", "processed cheese", "Dairy", "veg", true, [300, 18, 5, 23, 0, 0.2, 600, 0.7, 0.3, 1200, 100, 20, 2.5], [["1 slice", 20]]],
  ["Ghee", "clarified butter", "Fats", "veg", true, [900, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0], [["1 tsp", 5], ["1 tbsp", 14]]],
  ["Butter", "makhan", "Fats", "veg", true, [717, 0.9, 0.1, 81, 0, 0, 24, 0.2, 1.5, 640, 24, 2, 0.1], [["1 tsp", 5], ["1 tbsp", 14]]],
  ["Cooking Oil", "refined oil,mustard oil,sunflower oil", "Fats", "veg", true, [884, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0], [["1 tsp", 5], ["1 tbsp", 14]]],

  // Eggs, meat, fish
  ["Boiled Egg", "anda,whole egg", "Eggs", "egg", false, [155, 12.6, 1.1, 10.6, 0, 1.2, 50, 1.1, 2.2, 124, 126, 10, 1.05], [["1 egg", 50]]],
  ["Egg White (boiled)", "egg whites", "Eggs", "egg", false, [52, 10.9, 0.7, 0.2, 0, 0.1, 7, 0.09, 0, 166, 163, 11, 0], [["1 white", 33]]],
  ["Omelette", "masala omelette,anda bhurji", "Eggs", "egg", false, [180, 11, 2, 14, 0.3, 1.3, 55, 1, 2, 300, 140, 12, 1], [["2-egg omelette", 120]]],
  ["Egg Curry", "anda curry", "Eggs", "egg", false, [150, 8, 5, 11, 1, 1, 40, 0.6, 1.2, 380, 200, 15, 0.8], [["2 eggs + gravy", 200]]],
  ["Chicken Breast (cooked)", "grilled chicken,boiled chicken", "Meat & fish", "nonveg", false, [165, 31, 0, 3.6, 0, 1, 15, 0.3, 0.1, 74, 256, 29, 1], [["100 g", 100]]],
  ["Chicken Curry", "chicken gravy,chicken masala", "Meat & fish", "nonveg", false, [150, 14, 4, 9, 0.8, 1, 25, 0.3, 0.1, 400, 250, 22, 1.3], [KATORI]],
  ["Butter Chicken", "murgh makhani", "Meat & fish", "nonveg", false, [200, 13, 6, 14, 0.8, 1, 40, 0.3, 0.2, 450, 230, 20, 1.3], [KATORI]],
  ["Tandoori Chicken", "chicken tikka", "Meat & fish", "nonveg", false, [150, 25, 3, 4.5, 0.5, 1.2, 25, 0.3, 0.1, 450, 300, 28, 1.6], [["1 piece", 100]]],
  ["Fish Curry", "machli,rohu curry,meen curry", "Meat & fish", "nonveg", false, [130, 14, 4, 6.5, 0.5, 1, 60, 1.5, 3, 400, 300, 25, 0.6], [KATORI]],
  ["Mutton Curry", "goat curry,lamb curry", "Meat & fish", "nonveg", false, [200, 15, 4, 14, 0.8, 2, 20, 1.5, 0, 400, 250, 20, 3.5], [KATORI]],
  ["Tuna (canned in water)", "tuna", "Meat & fish", "nonveg", false, [116, 25.5, 0, 0.8, 0, 1.5, 11, 2.5, 1.7, 300, 237, 27, 0.8], [["1 can drained", 120]]],

  // Vegetable dishes
  ["Mixed Veg Sabzi", "sabji,mix veg", "Vegetables", "veg", false, [90, 2.5, 9, 5, 3, 0.8, 30, 0, 0, 300, 250, 20, 0.4], [KATORI]],
  ["Aloo Sabzi", "potato curry,aloo bhaji", "Vegetables", "veg", false, [120, 2, 16, 5.5, 2, 0.6, 15, 0, 0, 300, 350, 22, 0.3], [KATORI]],
  ["Palak Paneer", "saag paneer", "Vegetables", "veg", false, [150, 7, 5, 11, 2, 1.8, 200, 0.3, 0, 350, 300, 45, 1], [KATORI]],
  ["Paneer Butter Masala", "shahi paneer,paneer makhani", "Vegetables", "veg", false, [230, 8, 8, 19, 1, 0.8, 200, 0.3, 0, 450, 200, 20, 1], [KATORI]],
  ["Bhindi Sabzi", "okra,bhindi fry", "Vegetables", "veg", true, [100, 2, 8, 7, 3, 0.6, 70, 0, 0, 280, 250, 45, 0.5], [KATORI]],
  ["Baingan Bharta", "brinjal,eggplant", "Vegetables", "veg", false, [90, 2, 8, 6, 3, 0.4, 15, 0, 0, 300, 250, 15, 0.2], [KATORI]],
  ["Kadhi", "kadhi pakora", "Vegetables", "veg", true, [90, 3, 8, 5, 0.5, 0.5, 80, 0.1, 0, 350, 120, 12, 0.4], [KATORI]],
  ["Spinach (cooked, plain)", "palak", "Vegetables", "veg", true, [23, 3, 3.8, 0.3, 2.4, 3.6, 136, 0, 0, 70, 466, 87, 0.8], [["1 katori", 100]]],
  ["Boiled Potato", "aloo", "Vegetables", "veg", false, [87, 1.9, 20, 0.1, 1.8, 0.3, 5, 0, 0, 4, 379, 22, 0.3], [["1 medium", 150]]],
  ["Sweet Potato (boiled)", "shakarkandi", "Vegetables", "veg", false, [76, 1.4, 17.7, 0.1, 2.5, 0.7, 27, 0, 0, 27, 230, 18, 0.2], [["1 medium", 130]]],
  ["Salad (cucumber, tomato, onion)", "kachumber", "Vegetables", "veg", false, [20, 0.8, 4, 0.2, 1.2, 0.3, 15, 0, 0, 5, 200, 12, 0.2], [["1 bowl", 100]]],

  // Snacks & street food
  ["Samosa", "", "Snacks", "veg", false, [290, 5, 32, 16, 3, 1.2, 20, 0, 0, 420, 220, 20, 0.5], [["1 samosa", 70]]],
  ["Vada Pav", "wada pav", "Snacks", "veg", false, [290, 6, 40, 12, 3, 1.5, 40, 0, 0, 500, 250, 25, 0.6], [["1 vada pav", 130]]],
  ["Pav Bhaji", "", "Snacks", "veg", false, [175, 4, 24, 7, 3, 1.2, 30, 0, 0, 450, 250, 22, 0.5], [["1 plate", 300]]],
  ["Peanuts (roasted)", "moongphali,groundnuts", "Nuts & seeds", "veg", true, [585, 25, 21, 49, 8, 2.3, 55, 0, 0, 6, 660, 175, 3.3], [["1 handful", 30]]],
  ["Peanut Butter", "", "Nuts & seeds", "veg", true, [590, 25, 20, 50, 6, 1.9, 45, 0, 0, 400, 560, 155, 2.8], [["1 tbsp", 16]]],
  ["Almonds", "badam", "Nuts & seeds", "veg", true, [579, 21, 22, 50, 12.5, 3.7, 269, 0, 0, 1, 733, 270, 3.1], [["10 almonds", 12]]],
  ["Makhana (roasted)", "fox nuts,lotus seeds", "Nuts & seeds", "veg", true, [350, 9.7, 77, 0.1, 7, 1.4, 60, 0, 0, 1, 500, 60, 1.4], [["1 bowl", 30]]],
  ["Gulab Jamun", "", "Sweets", "veg", true, [325, 5, 50, 12, 0.5, 0.6, 80, 0.1, 0, 40, 80, 10, 0.4], [["1 piece", 40]]],

  // Fruits
  ["Banana", "kela", "Fruits", "veg", true, [89, 1.1, 22.8, 0.3, 2.6, 0.3, 5, 0, 0, 1, 358, 27, 0.15], [["1 medium", 100]]],
  ["Apple", "seb", "Fruits", "veg", true, [52, 0.3, 14, 0.2, 2.4, 0.1, 6, 0, 0, 1, 107, 5, 0.04], [["1 medium", 180]]],
  ["Mango", "aam", "Fruits", "veg", true, [60, 0.8, 15, 0.4, 1.6, 0.2, 11, 0, 0, 1, 168, 10, 0.1], [["1 cup", 165]]],
  ["Papaya", "papita", "Fruits", "veg", true, [43, 0.5, 11, 0.3, 1.7, 0.25, 20, 0, 0, 8, 182, 21, 0.08], [["1 bowl", 150]]],
  ["Orange", "santra", "Fruits", "veg", true, [47, 0.9, 12, 0.1, 2.4, 0.1, 40, 0, 0, 0, 181, 10, 0.07], [["1 orange", 130]]],
  ["Dates", "khajur", "Fruits", "veg", true, [282, 2.5, 75, 0.4, 8, 1, 39, 0, 0, 2, 656, 43, 0.3], [["1 date", 8]]],

  // Drinks & extras
  ["Chai (milk + sugar)", "tea,masala chai", "Drinks", "veg", true, [45, 1.2, 6.5, 1.4, 0, 0.05, 40, 0.1, 0, 15, 60, 6, 0.15], [["1 cup", 150]]],
  ["Coffee (milk + sugar)", "filter coffee", "Drinks", "veg", true, [45, 1.2, 6.5, 1.4, 0, 0.05, 40, 0.1, 0, 15, 90, 8, 0.15], [["1 cup", 150]]],
  ["Sugar", "cheeni", "Extras", "veg", true, [387, 0, 100, 0, 0, 0, 1, 0, 0, 1, 2, 0, 0], [["1 tsp", 4]]],
  ["Honey", "shahad", "Extras", "veg", false, [304, 0.3, 82, 0, 0.2, 0.4, 6, 0, 0, 4, 52, 2, 0.2], [["1 tsp", 7]]],
];

const KEYS = ["kcal", "protein", "carbs", "fat", "fiber", "iron", "calcium", "b12", "vitD", "sodium", "potassium", "magnesium", "zinc"] as const;

export const SEED_FOODS = [...rows, ...MORE_FOODS].map(([name, aliases, category, diet, jainFriendly, n, servings]) => ({
  name,
  aliases: aliases ? aliases.split(",") : [],
  category,
  diet,
  jainFriendly,
  per100g: Object.fromEntries(KEYS.map((k, i) => [k, n[i]])) as Nutrients,
  servings: [...servings.map(([label, grams]) => ({ label, grams })), { label: "grams", grams: 1 }],
  source: "seed" as const,
}));
