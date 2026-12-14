-- 011: Product Details (highlights, specifications, box contents, care & warranty)
-- Stores structured JSON details per product so every product page displays full specifications.

ALTER TABLE products ADD COLUMN IF NOT EXISTS details TEXT NULL;

UPDATE products SET details = '{
  "highlights": [
    "Soft-touch liquid silicone exterior with plush microfiber inner lining",
    "1.8 mm raised camera bezel and screen lip guard against flat-surface drops",
    "Supports Qi and magnetic wireless charging without removing the case",
    "Anodized tactile button covers with lint-resistant matte finish"
  ],
  "specs": {
    "Material": "Liquid silicone & microfiber lining",
    "Colour": "Warm Tan",
    "Finish": "Matte soft-touch",
    "Weight": "34 g",
    "Wireless Charging": "Compatible (Qi & magnetic)",
    "Origin": "India"
  },
  "inTheBox": "1 × Jacquard Protective Case, Microfiber Cleaning Cloth",
  "care": "Wipe clean with a soft damp cloth; avoid harsh alcohol solvents.",
  "warranty": "6-month replacement warranty against peeling or discolouration."
}' WHERE id = 1;

UPDATE products SET details = '{
  "highlights": [
    "Multi-microphone adaptive Active Noise Cancellation blocks commute and office noise",
    "Up to 30 hours continuous wireless playback with ANC on (40 h with ANC off)",
    "Multipoint Bluetooth 5.3 connects seamlessly to laptop and phone at once",
    "Quick charge delivers 3 hours of listening from just 3 minutes on USB-C"
  ],
  "specs": {
    "Driver Unit": "30 mm custom carbon-fibre dome",
    "Connectivity": "Bluetooth 5.3, USB-C audio, 3.5 mm AUX",
    "Battery Life": "30 hours (ANC On) / 40 hours (ANC Off)",
    "Microphones": "8-mic beamforming voice array",
    "Weight": "250 g",
    "Colour": "Obsidian Matte Black"
  },
  "inTheBox": "ANC Zony XM5 Headphones, Collapsible Hard Carry Case, USB-C Charging Cable, 1.2 m AUX Cable",
  "care": "Store inside the hard carry case when travelling; wipe ear cushions gently with a dry cloth.",
  "warranty": "1-year manufacturer warranty covering electronics and battery."
}' WHERE id = 2;

UPDATE products SET details = '{
  "highlights": [
    "24 hours combined playback from pocket-sized charging case (6 h per bud charge)",
    "IPX5 sweat and splash resistance built for workouts and rainy commutes",
    "Hall-switch instant auto-pairing the moment the case lid opens",
    "Dual environmental noise cancelling mics for clear voice calls"
  ],
  "specs": {
    "Driver Unit": "11 mm titanium-coated dynamic driver",
    "Connectivity": "Bluetooth 5.3 (10 m range)",
    "Battery Life": "6 h earbuds + 18 h charging case",
    "Water Resistance": "IPX5 sweat & splash resistant",
    "Charging Port": "USB-C fast charge",
    "Weight": "42 g (with charging case)"
  },
  "inTheBox": "True Wireless Earbuds, Charging Case, 3 × Silicone Ear Tip Pairs (S/M/L), USB-C Cable",
  "care": "Keep charging pins dry and clean silicone ear tips regularly.",
  "warranty": "1-year warranty against manufacturing defects."
}' WHERE id = 3;

UPDATE products SET details = '{
  "highlights": [
    "6.5-inch long-throw bass driver paired with a 1-inch silk-dome tweeter",
    "Acoustic-grade MDF cabinet finished in low-reflection matte black",
    "Front-firing bass reflex port allows placement close to walls or bookshelves",
    "Versatile wired & wireless playback with Bluetooth 5.2, RCA, Optical, and TRS"
  ],
  "specs": {
    "Output Power": "120 W RMS",
    "Drivers": "6.5-inch woofer + 1-inch silk-dome tweeter",
    "Frequency Response": "38 Hz – 22 kHz",
    "Inputs": "Bluetooth 5.2, Optical, RCA, Balanced TRS",
    "Dimensions": "32 × 21 × 26 cm",
    "Weight": "6.4 kg"
  },
  "inTheBox": "Woofer Bookshelf Speaker, Braided Power Cord, Acoustic Isolation Pads, Quick Start Guide",
  "care": "Dust cabinet with a dry microfiber cloth; keep away from direct moisture.",
  "warranty": "2-year electronics & driver warranty."
}' WHERE id = 4;

UPDATE products SET details = '{
  "highlights": [
    "Ergonomic reclined lounge silhouette crafted for reading corners and living spaces",
    "Upholstered in breathable rust-brown woven linen-blend fabric",
    "Tapered solid kiln-dried walnut legs with protective felt floor glides",
    "High-resilience 38-density foam seat cushion maintains shape over years"
  ],
  "specs": {
    "Upholstery": "Woven linen-blend (Rust Brown)",
    "Frame & Legs": "Kiln-dried solid walnut wood",
    "Dimensions": "76 × 82 × 79 cm (W × D × H)",
    "Seat Height": "41 cm",
    "Max Load": "135 kg",
    "Assembly": "Tool-free leg screw-in (approx. 10 min)"
  },
  "inTheBox": "Cleopatric Chair Shell, 4 × Tapered Walnut Legs, Brass Washers & Felt Glides",
  "care": "Vacuum weekly with a soft brush attachment; blot spills immediately with a clean cloth.",
  "warranty": "2-year structural frame and leg warranty."
}' WHERE id = 5;

UPDATE products SET details = '{
  "highlights": [
    "Curved wrap-around shell backrest with tailored vertical channel tufting",
    "Plush heavyweight ivory boucle fabric with tactile looped yarn texture",
    "Kiln-dried hardwood internal frame supported by solid ash legs",
    "Compact footprint sized for apartments, bedrooms, and studio lounges"
  ],
  "specs": {
    "Upholstery": "Heavyweight ivory boucle",
    "Frame & Legs": "Hardwood & solid ash",
    "Dimensions": "80 × 84 × 76 cm (W × D × H)",
    "Seat Depth": "56 cm",
    "Max Load": "140 kg",
    "Assembly": "Arrives fully assembled"
  },
  "inTheBox": "Borivili Chase Armchair, Pre-fitted Floor Protectors, Upholstery Care Card",
  "care": "Spot clean with upholstery foam or professional dry-clean only.",
  "warranty": "2-year structural frame warranty."
}' WHERE id = 6;

UPDATE products SET details = '{
  "highlights": [
    "Generously proportioned 3-seater sofa upholstered in breathable Belgian-weave linen",
    "Includes two matching accent cushions and a textured woven cotton throw",
    "Removable, zip-off seat and back cushion covers for effortless laundering",
    "Pocket-spring core wrapped in plush down-alternative fibre fill"
  ],
  "specs": {
    "Upholstery": "100% Belgian-weave linen",
    "Seating Capacity": "3 Adults",
    "Frame": "Seasoned teak & birch plywood",
    "Dimensions": "218 × 94 × 82 cm (W × D × H)",
    "Max Load": "320 kg",
    "Assembly": "Leg attachment included on delivery"
  },
  "inTheBox": "3-Seater Sofa Base, 3 × Seat Cushions, 3 × Back Cushions, 2 × Accent Cushions, 1 × Cotton Throw",
  "care": "Machine wash removable covers cold on gentle cycle; line dry in shade.",
  "warranty": "3-year frame and suspension warranty."
}' WHERE id = 7;

UPDATE products SET details = '{
  "highlights": [
    "Hand-thrown stoneware ring silhouette with an architectural hollow centre",
    "Satin-matte cream mineral glaze fired at 1,220 °C for watertight durability",
    "Weighted unglazed base protects wood and marble tabletops",
    "Styles effortlessly with dried pampas, eucalyptus stems, or as a standalone object"
  ],
  "specs": {
    "Material": "High-fired stoneware ceramic",
    "Finish": "Matte cream mineral glaze",
    "Dimensions": "22 × 9 × 25 cm",
    "Neck Opening": "3.2 cm",
    "Weight": "1.15 kg",
    "Craft": "Hand-thrown in Pondicherry"
  },
  "inTheBox": "1 × Luxe Ring Ceramic Vase, Care & Styling Leaflet",
  "care": "Hand wash with mild soap and warm water; avoid abrasive scourers.",
  "warranty": "7-day transit damage replacement guarantee."
}' WHERE id = 8;

UPDATE products SET details = '{
  "highlights": [
    "Coordinated pair of architectural ceramic vases in Warm Sand and Matte Chalk",
    "Subtle vertical ribbing catches natural light across shelves and consoles",
    "Watertight glazed interior suitable for fresh cut blooms and greenery",
    "Varied heights create instant visual balance on dining tables or credenzas"
  ],
  "specs": {
    "Material": "Textured stoneware ceramic",
    "Colours": "Warm Sand & Matte Chalk",
    "Tall Vase Size": "26 × 12 cm",
    "Short Vase Size": "18 × 14 cm",
    "Set Count": "2 Vases",
    "Weight": "1.9 kg combined"
  },
  "inTheBox": "1 × Tall Sand Ceramic Vase, 1 × Short Chalk Ceramic Vase",
  "care": "Rinse gently with lukewarm water and wipe dry with a soft cloth.",
  "warranty": "7-day transit damage replacement guarantee."
}' WHERE id = 9;

UPDATE products SET details = '{
  "highlights": [
    "Ceramide-rich barrier repair cream with olive squalane and colloidal oat",
    "Fast-absorbing velvet texture leaves zero greasy shine under sunscreen or makeup",
    "Fragrance-free, silicone-free, and non-comedogenic formula",
    "Clinically tested for normal, dry, and sensitive skin types"
  ],
  "specs": {
    "Net Weight": "50 g / 1.76 oz",
    "Key Actives": "Ceramide NP, Squalane, 2% Niacinamide",
    "Skin Type": "Normal, dry & sensitive skin",
    "Formulation": "Vegan, Fragrance-free, Paraben-free",
    "Container": "Recyclable frosted glass jar",
    "Shelf Life": "24 months from manufacture"
  },
  "inTheBox": "1 × Skin Velore Creme Jar (50 g), Hygienic Application Spatula",
  "care": "Store in a cool dry place away from direct sunlight; close lid tightly after use.",
  "warranty": "Non-returnable once inner hygiene seal is opened."
}' WHERE id = 10;

UPDATE products SET details = '{
  "highlights": [
    "Weightless water-gel radiance serum that doubles as a breathable sheer tint",
    "Multi-molecular hyaluronic acid and Vitamin C brighten and hydrate on contact",
    "Layers smoothly over daily moisturizer or underneath foundation",
    "Precision glass dropper dispenses controlled single-application drops"
  ],
  "specs": {
    "Net Volume": "30 ml / 1.0 fl oz",
    "Key Actives": "Hyaluronic Acid, Vitamin C (SAP), Sea Buckthorn",
    "Finish": "Dewy sheer skin-tint",
    "Skin Type": "Dull, normal & combination skin",
    "Formulation": "Cruelty-free, Alcohol-free, Vegan",
    "Shelf Life": "18 months"
  },
  "inTheBox": "1 × Alu Radiance Serum (30 ml) with Glass Dropper",
  "care": "Shake gently before use; apply 2–3 drops onto cleansed skin morning or evening.",
  "warranty": "Non-returnable once seal is broken."
}' WHERE id = 11;

UPDATE products SET details = '{
  "highlights": [
    "Buildable sheer-to-medium natural-skin coverage without creasing or caking",
    "Infused with botanical peptides for up to 12 hours of breathable comfort",
    "Humidity-resistant and flash-friendly mineral pigments",
    "Twist-lock airless pump bottle prevents spills in travel kits"
  ],
  "specs": {
    "Net Volume": "30 ml / 1.0 fl oz",
    "Coverage": "Buildable sheer to medium",
    "Finish": "Natural satin-skin",
    "Wear Time": "Up to 12 hours",
    "Formulation": "Vegan, Dermatologist tested, Non-comedogenic",
    "Shelf Life": "24 months"
  },
  "inTheBox": "1 × Alu Liquid Foundation (30 ml Airless Pump Bottle)",
  "care": "Blend with a damp beauty sponge or fingertips; lock pump nozzle after each use.",
  "warranty": "Non-returnable once opened."
}' WHERE id = 12;

UPDATE products SET details = '{
  "highlights": [
    "Breathable wheel-thrown red terracotta pots promote healthy root oxygenation",
    "Pre-drilled drainage holes paired with glazed water-catch saucers",
    "Graduated two-piece set ideal for pothos, snake plants, herbs, and succulents",
    "Natural clay finish develops an authentic organic patina over time"
  ],
  "specs": {
    "Material": "Natural kiln-fired terracotta",
    "Set Count": "2 Planters + 2 Glazed Saucers",
    "Large Size": "18 × 17 cm",
    "Medium Size": "14 × 13 cm",
    "Drainage": "Center bottom hole with matching tray",
    "Weight": "2.4 kg combined"
  },
  "inTheBox": "2 × Terracotta Indoor Planters, 2 × Matching Glazed Drainage Trays",
  "care": "Wipe mineral deposits with a damp brush and mild vinegar-water rinse.",
  "warranty": "7-day transit breakage replacement."
}' WHERE id = 13;

UPDATE products SET details = '{
  "highlights": [
    "Solid seasoned walnut riser elevates studio speakers to optimal ear height",
    "4 mm natural cork isolation pads dampen desk vibrations and resonance",
    "Rear cable pass-through keeps XLR, TRS, and power leads neatly routed",
    "Supports bookshelf monitors, DACs, and audio interfaces up to 18 kg"
  ],
  "specs": {
    "Material": "Solid walnut wood + natural cork",
    "Finish": "Hand-rubbed matte tung oil",
    "Dimensions": "28 × 22 × 11 cm",
    "Load Capacity": "18 kg",
    "Weight": "1.7 kg",
    "Compatibility": "Fits 4–7 inch studio monitors & desktop speakers"
  },
  "inTheBox": "1 × Walnut Studio Monitor Stand, Pre-attached Cork Isolation Pads",
  "care": "Dust with a dry cloth; nourish wood once a year with natural beeswax or tung oil.",
  "warranty": "1-year craftsmanship warranty."
}' WHERE id = 14;
