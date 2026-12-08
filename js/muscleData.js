/* =============================================
   GYMTRACK — MUSKELDATEN (geteilt)

   Reine Daten ohne Logik: die 16 Gruppen, die Übersetzung alter Gruppen-Ids,
   die Schlagwörter für die Erkennung aus dem Übungsnamen, die Standard-
   Kategorien und der Muskelkatalog.

   Die Datei wird zweimal benutzt und darf deshalb weder import noch export
   enthalten:
     - in der App als normales <script> (js/muscles.js, js/muscleCatalog.js)
     - im Claude-Connector (supabase/functions/mcp) per import als Modul
   So gibt es die Liste nur einmal, und App und Connector können nicht
   auseinanderlaufen.
   ============================================= */

globalThis.DSCPLN_MUSCLE_DATA = {
  // Die 16 Gruppen, mit denen Karte, Wochenvolumen und Kraftentwicklung rechnen.
  groups: [
  { id: 'chest',       de: 'Brust',             en: 'Chest' },
  { id: 'delts_front', de: 'Schulter vorne',    en: 'Front delts' },
  { id: 'delts_side',  de: 'Schulter seitlich', en: 'Side delts' },
  { id: 'delts_rear',  de: 'Schulter hinten',   en: 'Rear delts' },
  { id: 'biceps',      de: 'Bizeps',            en: 'Biceps' },
  { id: 'triceps',     de: 'Trizeps',           en: 'Triceps' },
  { id: 'forearms',    de: 'Unterarme',         en: 'Forearms' },
  { id: 'lats',        de: 'Lat',               en: 'Lats' },
  { id: 'upper_back',  de: 'Oberer Rücken',     en: 'Upper back' },
  { id: 'lower_back',  de: 'Unterer Rücken',    en: 'Lower back' },
  { id: 'abs',         de: 'Bauch',             en: 'Abs' },
  { id: 'quads',       de: 'Quadrizeps',        en: 'Quads' },
  { id: 'hamstrings',  de: 'Beinbeuger',        en: 'Hamstrings' },
  { id: 'glutes',      de: 'Gesäß',             en: 'Glutes' },
  { id: 'adductors',   de: 'Adduktoren',        en: 'Adductors' },
  { id: 'calves',      de: 'Waden',             en: 'Calves' }
],

  // Bis v5.37 gab es 12 Gruppen. Gespeichertes wird beim Lesen übersetzt.
  legacy: {
  shoulders: ['delts_front', 'delts_side'],
  back:      ['lats', 'upper_back'],
  traps:     ['upper_back']
},

  /* Schlagwörter im (vereinheitlichten) Übungsnamen -> Muskelanteile.
     1 = primär, 0.5 = sekundär. Der erste Treffer gewinnt, deshalb stehen
     spezifische Begriffe vor allgemeinen. */
  keywords: [
  // Beinbeuger vor allem mit "curl"
  [['beinbeuger', 'leg curl', 'beincurl', 'hamstring', 'beinbizeps', 'nordic'], { hamstrings: 1 }],
  // Unterarm-spezifisch vor Bizeps-Curls; Planks/Unterarmstütz sind Bauch
  [['plank', 'planke', 'unterarmstütz', 'crunch', 'sit up', 'situp', 'beinheben', 'leg raise', 'knee raise',
    'russian twist', 'ab wheel', 'ab roller', 'hollow', 'pallof', 'dead bug', 'bauch'], { abs: 1 }],
  [['wrist curl', 'handgelenk', 'unterarmcurl', 'unterarm curl', 'forearm', 'reverse curl', 'griffkraft',
    'farmer', 'dead hang', 'hang ', 'suitcase', 'carry'], { forearms: 1 }],
  [['bizeps', 'biceps', 'curl', 'hammer curl', 'preacher', 'scott'], { biceps: 1, forearms: 0.5 }],
  [['trizeps', 'triceps', 'pushdown', 'push down', 'skull', 'french', 'kickback', 'overhead extension'], { triceps: 1 }],
  [[' dip'], { triceps: 1, chest: 0.5, delts_front: 0.5 }],

  // Hintere Schulter vor Brust-Butterfly und vor Rudern
  [['reverse butterfly', 'reverse fly', 'reverse pec', 'rear delt', 'face pull', 'vorgebeugtes seitheben',
    'archer pull', 'hintere schulter'], { delts_rear: 1, upper_back: 0.5 }],
  [['aufrechtes rudern', 'upright row'], { delts_side: 1, upper_back: 0.5 }],
  [['seitheben', 'lateral raise', 'side raise', 'seitliche schulter'], { delts_side: 1 }],
  [['frontheben', 'front raise'], { delts_front: 1 }],
  [['schulterdrücken', 'shoulder press', 'overhead press', 'military', 'arnold', 'nackendrücken', 'ohp'],
   { delts_front: 1, delts_side: 0.5, triceps: 0.5 }],

  // Beine
  [['wade', 'calf', 'calves', 'tibialis'], { calves: 1 }],
  [['adduktor', 'adductor', 'copenhagen'], { adductors: 1 }],
  [['abduktor', 'abductor', 'abduction'], { glutes: 1 }],
  [['hip thrust', 'glute', 'gesäß', 'bridge', 'brücke'], { glutes: 1, hamstrings: 0.5 }],
  [['rumänisch', 'romanian', 'rdl', 'good morning', 'gestreckte', 'stiff leg'], { hamstrings: 1, glutes: 1, lower_back: 0.5 }],
  [['back extension', 'hyperextension', 'rückenstrecker', 'rückenstrecken'], { lower_back: 1, glutes: 0.5, hamstrings: 0.5 }],
  [['trap bar', 'trapbar', 'kreuzheben', 'deadlift'],
   { hamstrings: 1, glutes: 1, lower_back: 1, quads: 0.5, upper_back: 0.5, forearms: 0.5 }],
  [['beinstrecker', 'leg extension'], { quads: 1 }],
  [['beinpresse', 'leg press', 'hackenschmidt', 'hack squat'], { quads: 1, glutes: 0.5, adductors: 0.5 }],
  [['kniebeuge', 'squat', 'ausfallschritt', 'lunge', 'step up', 'bulgar', 'split squat'], { quads: 1, glutes: 1, adductors: 0.5 }],
  [['jump', 'sprung', 'sprünge'], { quads: 1, glutes: 0.5, calves: 0.5 }],

  // Rücken
  [['klimmz', 'pull up', 'pullup', 'chin up', 'chinup', 'latzug', 'lat pull', 'pulldown', 'pull down'],
   { lats: 1, upper_back: 0.5, biceps: 0.5 }],
  [['pullover'], { lats: 1, chest: 0.5 }],
  [['shrug', 'nackenheben', 'trapez'], { upper_back: 1 }],
  [['rudern', ' row'], { upper_back: 1, lats: 1, biceps: 0.5, delts_rear: 0.5 }],

  // Brust
  [['butterfly', 'fliegende', ' fly', 'flys', 'flyes', 'cable cross', 'crossover', 'pec deck'], { chest: 1, delts_front: 0.5 }],
  [['bankdrücken', 'bench', 'brustpresse', 'chest press', 'incline press', 'decline press', 'schrägbank',
    'liegestütz', 'push up', 'pushup'], { chest: 1, triceps: 0.5, delts_front: 0.5 }]
],

  // Grobe Zuordnung der Standard-Kategorien, wenn nichts anderes greift.
  // Cardio und Dehnen zahlen bewusst nicht ein.
  categoryDefaults: {
  'Brust':     { chest: 1, triceps: 0.5, delts_front: 0.5 },
  'Rücken':    { lats: 1, upper_back: 1, biceps: 0.5 },
  'Schultern': { delts_front: 1, delts_side: 1 },
  'Arme':      { biceps: 1, triceps: 1 },
  'Beine':     { quads: 1, glutes: 0.5, hamstrings: 0.5 },
  'Core':      { abs: 1 }
},

  // Katalog: [id, Gruppe, Deutsch, Englisch, Latein, weitere Namen …]
  catalog: [
  // Brust
  ['m_pec_major',      'chest', 'Großer Brustmuskel', 'Pectoralis major', 'Musculus pectoralis major', 'pecs', 'pec', 'brustmuskel'],
  ['m_pec_upper',      'chest', 'Obere Brust', 'Upper chest', 'Pars clavicularis', 'clavicular head', 'schlüsselbeinanteil', 'obere brustmuskulatur'],
  ['m_pec_lower',      'chest', 'Untere Brust', 'Lower chest', 'Pars abdominalis', 'sternal head', 'mittlere brust', 'brustbeinanteil'],
  ['m_pec_minor',      'chest', 'Kleiner Brustmuskel', 'Pectoralis minor', 'Musculus pectoralis minor', 'pec minor'],

  // Schultern
  ['m_delt_front',     'delts_front', 'Vorderer Deltamuskel', 'Anterior deltoid', 'Pars clavicularis deltoidei', 'front delt', 'vordere schulter'],
  ['m_subscapularis',  'delts_front', 'Unterschulterblattmuskel', 'Subscapularis', 'Musculus subscapularis', 'innenrotator', 'innenrotation'],
  ['m_delt_side',      'delts_side',  'Seitlicher Deltamuskel', 'Lateral deltoid', 'Pars acromialis', 'side delt', 'medial deltoid', 'seitliche schulter'],
  ['m_supraspinatus',  'delts_side',  'Obergrätenmuskel', 'Supraspinatus', 'Musculus supraspinatus'],
  ['m_delt_rear',      'delts_rear',  'Hinterer Deltamuskel', 'Posterior deltoid', 'Pars spinalis', 'rear delt', 'rear delts', 'hintere schulter'],
  ['m_rotator_cuff',   'delts_rear',  'Rotatorenmanschette', 'Rotator cuff', 'Cuff', 'rotatoren', 'außenrotator', 'aussenrotation', 'external rotators'],
  ['m_infraspinatus',  'delts_rear',  'Untergrätenmuskel', 'Infraspinatus', 'Musculus infraspinatus'],
  ['m_teres_minor',    'delts_rear',  'Kleiner Rundmuskel', 'Teres minor', 'Musculus teres minor'],

  // Arme
  ['m_biceps_long',    'biceps',  'Bizeps langer Kopf', 'Biceps long head', 'Caput longum bicipitis', 'bizepssehne', 'biceps tendon'],
  ['m_biceps_short',   'biceps',  'Bizeps kurzer Kopf', 'Biceps short head', 'Caput breve bicipitis'],
  ['m_brachialis',     'biceps',  'Oberarmmuskel', 'Brachialis', 'Musculus brachialis', 'armbeuger'],
  ['m_triceps_long',   'triceps', 'Trizeps langer Kopf', 'Triceps long head', 'Caput longum tricipitis', 'trizepssehne', 'triceps tendon'],
  ['m_triceps_lat',    'triceps', 'Trizeps seitlicher Kopf', 'Triceps lateral head', 'Caput laterale tricipitis', 'äußerer trizeps'],
  ['m_triceps_med',    'triceps', 'Trizeps mittlerer Kopf', 'Triceps medial head', 'Caput mediale tricipitis', 'innerer trizeps'],
  ['m_anconeus',       'triceps', 'Ellenbogenmuskel', 'Anconeus', 'Musculus anconeus'],
  ['m_brachioradialis','forearms', 'Oberarmspeichenmuskel', 'Brachioradialis', 'Musculus brachioradialis', 'speichenmuskel'],
  ['m_wrist_flexors',  'forearms', 'Unterarmbeuger', 'Wrist flexors', 'Flexor carpi', 'handgelenkbeuger', 'handgelenk flexion'],
  ['m_wrist_extensors','forearms', 'Unterarmstrecker', 'Wrist extensors', 'Extensor carpi', 'handgelenkstrecker', 'handgelenk extension', 'tennisarm'],
  ['m_finger_flexors', 'forearms', 'Fingerbeuger', 'Finger flexors', 'Flexor digitorum', 'griffkraft', 'grip', 'griff'],
  ['m_pronator',       'forearms', 'Runder Einwärtsdreher', 'Pronator teres', 'Musculus pronator teres', 'pronator', 'pronation'],
  ['m_supinator',      'forearms', 'Auswärtsdreher', 'Supinator', 'Musculus supinator', 'supination'],

  // Rücken
  ['m_lats',           'lats',       'Breiter Rückenmuskel', 'Latissimus dorsi', 'Musculus latissimus dorsi', 'lat', 'latissimus'],
  ['m_teres_major',    'lats',       'Großer Rundmuskel', 'Teres major', 'Musculus teres major'],
  ['m_traps_upper',    'upper_back', 'Oberer Trapez', 'Upper trapezius', 'Pars descendens trapezii', 'nacken', 'upper traps', 'trapez oben'],
  ['m_traps_mid',      'upper_back', 'Mittlerer Trapez', 'Middle trapezius', 'Pars transversa trapezii', 'mid traps'],
  ['m_traps_lower',    'upper_back', 'Unterer Trapez', 'Lower trapezius', 'Pars ascendens trapezii', 'lower traps'],
  ['m_rhomboids',      'upper_back', 'Rhomboiden', 'Rhomboids', 'Musculi rhomboidei', 'rhomboideus', 'rautenmuskel', 'rautenmuskeln'],
  ['m_levator_scap',   'upper_back', 'Schulterblattheber', 'Levator scapulae', 'Musculus levator scapulae'],
  ['m_neck_ext',       'upper_back', 'Nackenstrecker', 'Neck extensors', 'Splenius', 'nackenmuskulatur'],
  ['m_neck_flex',      'upper_back', 'Halsbeuger', 'Neck flexors', 'Sternocleidomastoideus', 'kopfwender', 'scm'],
  ['m_erector',        'lower_back', 'Rückenstrecker', 'Erector spinae', 'Musculus erector spinae', 'lower back', 'unterer rücken', 'rückenstreckermuskulatur'],
  ['m_multifidus',     'lower_back', 'Vielgespaltener Muskel', 'Multifidus', 'Musculus multifidus', 'tiefe rückenmuskulatur'],
  ['m_ql',             'lower_back', 'Quadratischer Lendenmuskel', 'Quadratus lumborum', 'Musculus quadratus lumborum', 'ql', 'lendenmuskel'],

  // Rumpf
  ['m_rectus_abd',     'abs', 'Gerader Bauchmuskel', 'Rectus abdominis', 'Musculus rectus abdominis', 'sixpack', 'six pack', 'bauchmuskeln'],
  ['m_abs_upper',      'abs', 'Oberer Bauch', 'Upper abs', 'Rectus abdominis pars superior', 'obere bauchmuskeln'],
  ['m_abs_lower',      'abs', 'Unterer Bauch', 'Lower abs', 'Rectus abdominis pars inferior', 'untere bauchmuskeln'],
  ['m_obliques',       'abs', 'Schräge Bauchmuskeln', 'Obliques', 'Musculus obliquus abdominis', 'seitliche bauchmuskeln', 'external oblique', 'internal oblique'],
  ['m_transversus',    'abs', 'Querer Bauchmuskel', 'Transversus abdominis', 'Musculus transversus abdominis', 'tva', 'tiefe bauchmuskulatur', 'core'],
  ['m_serratus',       'abs', 'Sägemuskel', 'Serratus anterior', 'Musculus serratus anterior', 'serratus', 'boxermuskel'],

  // Beine vorne
  ['m_rectus_fem',     'quads', 'Gerader Schenkelmuskel', 'Rectus femoris', 'Musculus rectus femoris'],
  ['m_vastus_lat',     'quads', 'Äußerer Schenkelmuskel', 'Vastus lateralis', 'Musculus vastus lateralis', 'outer quad'],
  ['m_vastus_med',     'quads', 'Innerer Schenkelmuskel', 'Vastus medialis', 'Musculus vastus medialis', 'vmo', 'teardrop', 'tropfen'],
  ['m_vastus_int',     'quads', 'Mittlerer Schenkelmuskel', 'Vastus intermedius', 'Musculus vastus intermedius'],
  ['m_hip_flexors',    'quads', 'Hüftbeuger', 'Hip flexors', 'Iliopsoas', 'psoas', 'hüftbeugemuskel'],
  ['m_sartorius',      'quads', 'Schneidermuskel', 'Sartorius', 'Musculus sartorius'],

  // Beine hinten
  ['m_biceps_fem',     'hamstrings', 'Zweiköpfiger Schenkelmuskel', 'Biceps femoris', 'Musculus biceps femoris', 'beinbizeps', 'äußerer beinbeuger'],
  ['m_semitendinosus', 'hamstrings', 'Halbsehnenmuskel', 'Semitendinosus', 'Musculus semitendinosus', 'innerer beinbeuger'],
  ['m_semimembran',    'hamstrings', 'Plattsehnenmuskel', 'Semimembranosus', 'Musculus semimembranosus'],
  ['m_glute_max',      'glutes', 'Großer Gesäßmuskel', 'Gluteus maximus', 'Musculus gluteus maximus', 'glute max', 'po'],
  ['m_glute_med',      'glutes', 'Mittlerer Gesäßmuskel', 'Gluteus medius', 'Musculus gluteus medius', 'glute med', 'abduktoren', 'hüftabduktoren'],
  ['m_glute_min',      'glutes', 'Kleiner Gesäßmuskel', 'Gluteus minimus', 'Musculus gluteus minimus', 'glute min'],
  ['m_tfl',            'glutes', 'Schenkelbindenspanner', 'Tensor fasciae latae', 'Musculus tensor fasciae latae', 'tfl'],
  ['m_hip_rotators',   'glutes', 'Tiefe Hüftrotatoren', 'Deep hip rotators', 'Piriformis', 'birnenförmiger muskel', 'hüftrotatoren'],
  ['m_add_longus',     'adductors', 'Langer Schenkelanzieher', 'Adductor longus', 'Musculus adductor longus'],
  ['m_add_brevis',     'adductors', 'Kurzer Schenkelanzieher', 'Adductor brevis', 'Musculus adductor brevis'],
  ['m_add_magnus',     'adductors', 'Großer Schenkelanzieher', 'Adductor magnus', 'Musculus adductor magnus'],
  ['m_gracilis',       'adductors', 'Schlanker Muskel', 'Gracilis', 'Musculus gracilis'],
  ['m_pectineus',      'adductors', 'Kammmuskel', 'Pectineus', 'Musculus pectineus'],

  // Unterschenkel
  ['m_gastrocnemius',  'calves', 'Zwillingswadenmuskel', 'Gastrocnemius', 'Musculus gastrocnemius', 'gastro', 'wadenmuskel', 'achillessehne'],
  ['m_soleus',         'calves', 'Schollenmuskel', 'Soleus', 'Musculus soleus', 'tiefe wade'],
  ['m_tibialis_ant',   'calves', 'Vorderer Schienbeinmuskel', 'Tibialis anterior', 'Musculus tibialis anterior', 'tibialis', 'schienbein', 'shin'],
  ['m_tibialis_post',  'calves', 'Hinterer Schienbeinmuskel', 'Tibialis posterior', 'Musculus tibialis posterior'],
  ['m_peroneus',       'calves', 'Peroneus', 'Peroneals', 'Musculi fibulares', 'wadenbeinmuskeln', 'fibularis']
],

  // Im Gym heißen diese auch auf Deutsch lateinisch ("Brachialis"): angezeigt
  // wird dann der gängige Name, der deutsche Fachname bleibt Suchbegriff.
  gymNameFirst: [
  'm_subscapularis', 'm_supraspinatus', 'm_infraspinatus', 'm_teres_minor', 'm_teres_major',
  'm_brachialis', 'm_anconeus', 'm_brachioradialis', 'm_pronator', 'm_supinator',
  'm_levator_scap', 'm_multifidus', 'm_ql', 'm_serratus',
  'm_rectus_fem', 'm_vastus_lat', 'm_vastus_med', 'm_vastus_int', 'm_sartorius',
  'm_biceps_fem', 'm_semitendinosus', 'm_semimembran',
  'm_glute_max', 'm_glute_med', 'm_glute_min', 'm_tfl',
  'm_add_longus', 'm_add_brevis', 'm_add_magnus', 'm_gracilis', 'm_pectineus',
  'm_gastrocnemius', 'm_soleus', 'm_tibialis_ant', 'm_tibialis_post'
],

  // Zusätzliche Suchbegriffe für die Gruppen selbst.
  groupSynonyms: {
  chest:       ['brustmuskulatur', 'pectorals'],
  delts_front: ['front delts', 'vordere delts'],
  delts_side:  ['side delts', 'lateral delts'],
  delts_rear:  ['rear delts', 'hintere delts'],
  biceps:      ['bizeps', 'biceps brachii'],
  triceps:     ['trizeps', 'triceps brachii'],
  forearms:    ['unterarm', 'forearm'],
  lats:        ['latissimus'],
  upper_back:  ['trapez', 'traps', 'trapezius', 'nacken'],
  lower_back:  ['lendenbereich'],
  abs:         ['bauchmuskeln', 'rumpf', 'core'],
  quads:       ['quadrizeps', 'oberschenkel vorne', 'quadriceps', 'patellarsehne', 'patellasehne'],
  hamstrings:  ['oberschenkel hinten', 'ischiocrurale', 'hamstringsehne'],
  glutes:      ['po', 'hintern', 'gluteus', 'glute'],
  adductors:   ['innenschenkel', 'leiste', 'adduktoren', 'adductor'],
  calves:      ['wade', 'unterschenkel', 'calf', 'achillessehne']
}
};
