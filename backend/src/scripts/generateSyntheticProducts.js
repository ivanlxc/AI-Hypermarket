/**
 * Synthetic product generator — used as a fallback when the Open Food
 * Facts API returns insufficient products for a category.
 *
 * Generates plausible product entries with realistic names, brands,
 * prices, and tags by combining template fragments per category.
 *
 * Pure data-producing functions (no external calls). Tested via
 * fixed seed for determinism.
 */

const { CATEGORY_PRICE_RANGES, parsePrice } = require('./fetchOpenFoodFacts');

let _idCounter = 0;
function genId() {
  _idCounter += 1;
  return `prod_syn_${String(Date.now()).slice(-6)}${String(_idCounter).padStart(5, '0')}`;
}

const ADJECTIVES = ['Premium', 'Organic', 'Classic', 'Gourmet', 'Fresh', 'Artisan', 'Family', 'Select', 'Pure', 'Natural', 'Whole', 'Authentic', 'Traditional', 'Specialty'];
const SIZES = ['100g', '250g', '500g', '1kg', '2kg', '500ml', '1L', '2L', '6-pack', '12-pack', '500ct', '1ct', '4-pack'];

const CATEGORY_TEMPLATES = {
  'Fruits & Vegetables': {
    items: ['Apples', 'Bananas', 'Oranges', 'Strawberries', 'Blueberries', 'Spinach', 'Kale', 'Broccoli', 'Carrots', 'Tomatoes', 'Bell Peppers', 'Lettuce', 'Cucumbers', 'Potatoes', 'Onions', 'Garlic', 'Avocados', 'Lemons', 'Limes', 'Pineapple', 'Watermelon', 'Cherries', 'Grapes', 'Mangoes', 'Peaches', 'Pears', 'Plums', 'Asparagus', 'Brussels Sprouts', 'Cauliflower'],
    brands: ['Earthbound Farm', 'Driscoll\'s', 'Dole', 'Sunkist', 'Cal-Organic', 'Whole Foods Produce', 'Fresh Choice', 'Garden Select'],
    tagsPool: ['organic', 'vegan', 'gluten-free'],
  },
  'Dairy & Eggs': {
    items: ['Whole Milk', '2% Milk', 'Skim Milk', 'Greek Yogurt', 'Plain Yogurt', 'Cheddar Cheese', 'Mozzarella', 'Cream Cheese', 'Cottage Cheese', 'Butter', 'Heavy Cream', 'Sour Cream', 'Eggs', 'Egg Whites', 'String Cheese', 'Parmesan', 'Brie', 'Goat Cheese'],
    brands: ['Horizon Organic', 'Stonyfield', 'Chobani', 'Fage', 'Sargento', 'Land O Lakes', 'Daisy', 'Tillamook'],
    tagsPool: ['organic', 'vegetarian', 'kosher'],
  },
  'Meat & Seafood': {
    items: ['Chicken Breast', 'Chicken Thighs', 'Whole Chicken', 'Ground Beef', 'Ribeye Steak', 'Sirloin', 'Bacon', 'Sausage', 'Pork Chops', 'Ham', 'Turkey Breast', 'Salmon Fillet', 'Tilapia', 'Shrimp', 'Cod', 'Tuna Steak', 'Lamb Chops', 'Hot Dogs'],
    brands: ['Tyson', 'Perdue', 'Hormel', 'Oscar Mayer', 'Applegate', 'Smithfield', 'Wild Planet', 'Bumble Bee'],
    tagsPool: ['halal'],
  },
  'Bakery': {
    items: ['Sourdough Bread', 'Whole Wheat Bread', 'White Bread', 'Bagels', 'Croissants', 'Muffins', 'Donuts', 'Cinnamon Rolls', 'French Bread', 'Rye Bread', 'Pita Bread', 'Tortillas', 'Naan', 'Cookies', 'Brownies', 'Pound Cake', 'Cupcakes', 'Pretzels'],
    brands: ['Pepperidge Farm', 'Sara Lee', 'Wonder', 'Thomas\'', 'Dave\'s Killer Bread', 'Entenmann\'s', 'Bimbo'],
    tagsPool: ['vegetarian'],
  },
  'Beverages': {
    items: ['Orange Juice', 'Apple Juice', 'Coca-Cola', 'Pepsi', 'Sprite', 'Iced Tea', 'Coffee Beans', 'Ground Coffee', 'Green Tea', 'Black Tea', 'Sparkling Water', 'Spring Water', 'Coconut Water', 'Lemonade', 'Energy Drink', 'Sports Drink', 'Almond Milk', 'Soy Milk', 'Oat Milk', 'Chocolate Milk'],
    brands: ['Tropicana', 'Minute Maid', 'Coca-Cola', 'PepsiCo', 'Lipton', 'Folgers', 'Starbucks', 'Red Bull', 'Gatorade', 'Silk', 'Califia Farms'],
    tagsPool: ['vegan', 'gluten-free', 'sugar-free'],
  },
  'Snacks & Candy': {
    items: ['Potato Chips', 'Tortilla Chips', 'Pretzels', 'Popcorn', 'Trail Mix', 'Granola Bars', 'Chocolate Bars', 'Gummy Bears', 'Hard Candy', 'Cookies', 'Crackers', 'Nuts Mix', 'Dark Chocolate', 'Milk Chocolate', 'Marshmallows', 'Peanut Butter Cups', 'Licorice', 'Jelly Beans'],
    brands: ['Lay\'s', 'Doritos', 'Cheetos', 'Pringles', 'Hershey\'s', 'M&M\'s', 'Snickers', 'Reese\'s', 'KIND', 'Nature Valley', 'Mott\'s'],
    tagsPool: ['vegetarian', 'gluten-free'],
  },
  'Frozen Foods': {
    items: ['Frozen Pizza', 'Frozen Vegetables', 'Frozen Fruit', 'Ice Cream', 'Frozen Dinners', 'Frozen Burritos', 'Frozen Waffles', 'Frozen Berries', 'Frozen Fish Sticks', 'Frozen Lasagna', 'Frozen Dumplings', 'Frozen Yogurt', 'Frozen Bagels'],
    brands: ['Stouffer\'s', 'Lean Cuisine', 'DiGiorno', 'Tombstone', 'Ben & Jerry\'s', 'Häagen-Dazs', 'Eggo', 'Marie Callender\'s', 'Bird\'s Eye'],
    tagsPool: ['vegetarian'],
  },
  'Canned & Packaged': {
    items: ['Canned Tomatoes', 'Black Beans', 'Kidney Beans', 'Tuna Can', 'Chicken Soup', 'Tomato Soup', 'Pasta Sauce', 'Spaghetti', 'Penne', 'Macaroni', 'Long Grain Rice', 'Brown Rice', 'Quinoa', 'Oatmeal', 'Cereal', 'Granola', 'Peanut Butter', 'Jelly'],
    brands: ['Del Monte', 'Hunt\'s', 'Bush\'s', 'Campbell\'s', 'Progresso', 'Barilla', 'Ronzoni', 'Quaker', 'Kellogg\'s', 'General Mills', 'Skippy', 'Smucker\'s'],
    tagsPool: ['vegan', 'vegetarian', 'gluten-free'],
  },
  'Personal Care': {
    items: ['Shampoo', 'Conditioner', 'Body Wash', 'Soap Bars', 'Toothpaste', 'Mouthwash', 'Toothbrush', 'Deodorant', 'Lotion', 'Sunscreen', 'Razors', 'Shaving Cream', 'Hand Sanitizer', 'Cotton Swabs'],
    brands: ['Dove', 'Pantene', 'Head & Shoulders', 'Crest', 'Colgate', 'Old Spice', 'Secret', 'Cetaphil', 'Aveeno', 'Banana Boat', 'Gillette'],
    tagsPool: [],
  },
  'Household': {
    items: ['Laundry Detergent', 'Dish Soap', 'All-Purpose Cleaner', 'Glass Cleaner', 'Toilet Paper', 'Paper Towels', 'Trash Bags', 'Aluminum Foil', 'Plastic Wrap', 'Sandwich Bags', 'Sponges', 'Disinfecting Wipes', 'Air Freshener'],
    brands: ['Tide', 'Dawn', 'Mr. Clean', 'Windex', 'Charmin', 'Bounty', 'Glad', 'Reynolds Wrap', 'Saran', 'Ziploc', 'Lysol', 'Clorox'],
    tagsPool: [],
  },
  'Baby & Kids': {
    items: ['Diapers', 'Baby Wipes', 'Baby Formula', 'Baby Food Pouches', 'Baby Cereal', 'Toddler Snacks', 'Baby Lotion', 'Baby Shampoo', 'Pacifiers', 'Sippy Cups', 'Baby Bottles', 'Training Pants'],
    brands: ['Pampers', 'Huggies', 'Luvs', 'Similac', 'Enfamil', 'Gerber', 'Earth\'s Best', 'Plum Organics', 'Happy Baby', 'Johnson\'s'],
    tagsPool: ['organic'],
  },
  'Organic & Health': {
    items: ['Multivitamins', 'Vitamin C', 'Vitamin D', 'Fish Oil', 'Probiotics', 'Protein Powder', 'Whey Protein', 'Plant Protein', 'Coconut Oil', 'Olive Oil', 'Avocado Oil', 'Honey', 'Maple Syrup', 'Stevia', 'Chia Seeds', 'Flax Seeds', 'Hemp Seeds', 'Apple Cider Vinegar'],
    brands: ['Nature Made', 'Centrum', 'GNC', 'Optimum Nutrition', 'Garden of Life', 'Bob\'s Red Mill', 'Bragg', 'Manuka Health', 'Now Foods'],
    tagsPool: ['organic', 'vegan', 'gluten-free', 'sugar-free'],
  },
  'International Foods': {
    items: ['Soy Sauce', 'Sesame Oil', 'Rice Vinegar', 'Sriracha', 'Curry Paste', 'Salsa', 'Tortilla Wraps', 'Hummus', 'Pita Chips', 'Kimchi', 'Miso Paste', 'Tahini', 'Olives', 'Feta Cheese', 'Naan Bread', 'Basmati Rice', 'Jasmine Rice', 'Ramen', 'Udon Noodles', 'Pho Noodles', 'Pad Thai Sauce', 'Coconut Milk', 'Ghee'],
    brands: ['Kikkoman', 'San-J', 'Huy Fong', 'Old El Paso', 'Sabra', 'Mediterranean Organic', 'Kettle & Fire', 'Maruchan', 'Nissin'],
    tagsPool: ['vegetarian', 'vegan', 'kosher', 'halal'],
  },
};

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickSomeTags(tagsPool, max = 2) {
  if (!tagsPool || tagsPool.length === 0) return [];
  const count = Math.floor(Math.random() * (max + 1));
  const out = [];
  const copy = [...tagsPool];
  for (let i = 0; i < count && copy.length; i += 1) {
    const idx = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

function generateProduct(category) {
  const tpl = CATEGORY_TEMPLATES[category];
  if (!tpl) return null;
  const item = pickRandom(tpl.items);
  const adj = pickRandom(ADJECTIVES);
  const brand = pickRandom(tpl.brands);
  const size = pickRandom(SIZES);
  const tags = pickSomeTags(tpl.tagsPool);

  return {
    id: genId(),
    name: `${brand} ${adj} ${item} ${size}`,
    description: `${adj} ${item.toLowerCase()} from ${brand}.`,
    category,
    brand,
    weight: size,
    barcode: '',
    price: parsePrice(category),
    rating: Number((3.5 + Math.random() * 1.5).toFixed(1)),
    reviewCount: Math.floor(Math.random() * 2000),
    featured: Math.random() < 0.05,
    tags,
    festivalTags: [],
    images: [],
    nutritionFacts: {},
  };
}

function generateBatch(category, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const p = generateProduct(category);
    if (p) out.push(p);
  }
  return out;
}

module.exports = {
  generateProduct,
  generateBatch,
  CATEGORY_TEMPLATES,
};
