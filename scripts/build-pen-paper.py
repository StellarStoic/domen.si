#!/usr/bin/env python3
"""Builds the PEN & PAPER article data: two articles, each in Slovene and English, plus the shelf index.

The text lives here rather than in the JSON so all four documents share one link table — every claim and
every person carries a URL that was fetched and its title read (scripts/check_article_links.py). Sections
that both articles reuse are written once per language and composed; the front matter, the takeaways, the
method note and the sources differ, because they are about different questions.

    python3 scripts/build-pen-paper.py
"""

import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "penPaper"

L = {
    # people
    "jansa": "https://sl.wikipedia.org/wiki/Janez_Jan%C5%A1a",
    "bavcar": "https://sl.wikipedia.org/wiki/Igor_Bav%C4%8Dar",
    "tovsak": "https://sl.wikipedia.org/wiki/Hilda_Tov%C5%A1ak",
    "golob": "https://sl.wikipedia.org/wiki/Robert_Golob",
    "svarc": "https://sl.wikipedia.org/wiki/Dominika_%C5%A0varc_Pipan",
    "frangez": "https://sl.wikipedia.org/wiki/Matev%C5%BE_Frange%C5%BE",
    "pocivalsek": "https://sl.wikipedia.org/wiki/Zdravko_Po%C4%8Dival%C5%A1ek",
    "stojmenova": "https://sl.wikipedia.org/wiki/Emilija_Stojmenova_Duh",
    "srot": "https://sl.wikipedia.org/wiki/Bo%C5%A1ko_%C5%A0rot",
    "snezic": "https://sl.wikipedia.org/wiki/Rok_Sne%C5%BEi%C4%8D",
    "strancar": "https://sl.wikipedia.org/wiki/Ale%C5%A1_%C5%A0trancar",
    "domovina_w": "https://sl.wikipedia.org/wiki/Domovina_(medij)",
    "patria_w": "https://sl.wikipedia.org/wiki/Afera_Patria_(Slovenija)",
    # investigations and court reporting
    "nec_vodic": "https://necenzurirano.si/clanek/novice/vodic-po-korupcijskih-in-drugih-aferah-sds-1263929",
    "nec_stevanovic": "https://necenzurirano.si/clanek/preiskave/zoran-stevanovic-mladen-milanovic-donacija-srbska-pravoslavna-cerkev-kranj-1937075",
    "rtv_cista": "https://www.rtvslo.si/crna-kronika/cista-lopata-tovsakova-crnigoj-in-zidar-obsojeni-na-zaporno-kazen/280038",
    "rtv_bavcar": "https://www.rtvslo.si/crna-kronika/bavcar-in-golubic-pravnomocno-oproscena-v-zadevi-istrabenz/699872",
    "rtv_litijska": "https://www.rtvslo.si/slovenija/npu-v-zadevi-litijska-podal-vec-kazenskih-ovadb-svarc-pipan-resnica-slej-ko-prej-pride-na-dan/741141",
    "rtv_blackcube": "https://www.rtvslo.si/slovenija/kaksne-dokaze-o-aferi-black-cube-imajo-trenutno-preiskovalci-zadeve/779553",
    "rtv_spirit": "https://www.rtvslo.si/slovenija/zadeva-spirit-mreza-podjetij-vodi-do-banjaluke-in-roka-snezica/735083",
    "rtv_capl": "https://www.rtvslo.si/gospodarstvo/rok-capl-razresen-tri-tedne-po-ponujenem-odstopu-vodenje-spirita-prevzema-tamara-zajec-balazic/736449",
    "n1_litijska": "https://n1info.si/novice/slovenija/na-ministrstvu-tik-pred-naznanilom-svarc-pipan-ovadenemu-v-aferi-litijska-namenili-novo-funkcijo/",
    "n1_blackcube": "https://n1info.si/novice/slovenija/kaj-je-znanega-o-izraelski-zasebni-obvescevalni-agenciji-black-cube/",
    "n24_afere": "https://nova24tv.si/afere-golob-svarc-pipanova-stojmenova-duh-klopcic-preiskav-kriminala-se-je-zacel-odvijati/",
    "n24_litijska": "https://nova24tv.si/afera-litijska-ministrstvo-za-pravosodje-vlozilo-kazensko-ovadbo-zoper-nekdanjo-ministrico-dominiko-svarc-pipan/",
    "dem_litijska": "https://demokracija.si/fokus/navzkrizja-interesov-in-sumi-kaznivih-dejanj-na-ministrstvu-za-pravosodje/",
    "kpk2025": "https://www.kpk-rs.si/storage/uploads/66adb178-c231-4df3-bbfa-6ca6ec7be0a4/Letno-poro%C4%8Dilo-2025_za-objavo.pdf",
    "kpk2024": "https://www.kpk-rs.si/storage/uploads/5a0a2713-69c1-4d8b-b251-c2acb2eee4d9/Letno-poro%C4%8Dilo-2024_WEB.pdf",
    "nakratko": "https://nakratko.online/mediji",
    # primary sources for the essay
    "oj_eli": "https://eur-lex.europa.eu/eli/reg_impl/2025/1707/oj",
    "oj_celex": "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32025R1707",
    "oj_cellar": "http://publications.europa.eu/resource/celex/32025R1707",
    "euro7": "https://eur-lex.europa.eu/eli/reg/2024/1257/oj",
    # outlets
    "rtv": "https://www.rtvslo.si/",
    "sta": "https://www.sta.si/",
    "siol": "https://siol.net/",
    "24ur": "https://www.24ur.com/",
    "zurnal24": "https://www.zurnal24.si/",
    "finance": "https://www.finance.si/",
    "delo": "https://www.delo.si/",
    "dnevnik": "https://www.dnevnik.si/",
    "vecer": "https://vecer.com/",
    "primorske": "https://primorske.si/",
    "svet24": "https://svet24.si/",
    "mladina": "https://www.mladina.si/",
    "reporter": "https://reporter.si/",
    "druzina": "https://www.druzina.si/",
    "ognjisce": "https://www.ognjisce.si/",
    "nova24tv": "https://nova24tv.si/",
    "demokracija": "https://demokracija.si/",
    "domovina": "https://domovina.je/",
    "casnik": "https://casnik.si/",
    "info360": "https://info360.si/",
    "nec": "https://necenzurirano.si/",
    "podcrto": "https://podcrto.si/",
    "ostro": "https://ostro.si/",
}

PEOPLE = {
    "sl": [
        {"name": "Janez Janša", "url": L["jansa"], "role": "predsednik SDS, trikratni predsednik vlade",
         "affairs": "Mercator 2005, Imos/Trenta 2005, Nova KBM 2005–08, Patria 2008–15, premoženje 2013, Prijedor/Đuđić 2018, Black Cube 2026",
         "outcome": "brez pravnomočne obsodbe za korupcijo; v Patrii je bila sodba razveljavljena, zadeva je leta 2015 zastarala"},
        {"name": "Rok Snežič", "url": L["snezic"], "role": "podjetnik, povezan s SDS",
         "affairs": "Prijedor/Đuđić 2018, prodaja Planet TV 2020, terjatve HSE do BiH 2021",
         "outcome": "brez pravnomočne obsodbe za korupcijo po objavljenih virih"},
        {"name": "Hilda Tovšak", "url": L["tovsak"], "role": "nekdanja direktorica Vegrada in državna sekretarka",
         "affairs": "Čista lopata 2008, darila za TEŠ-6 2013",
         "outcome": "pravnomočno obsojena na 14 mesecev zapora (Čista lopata, pravnomočno 2013)"},
        {"name": "Igor Bavčar", "url": L["bavcar"], "role": "nekdanji prvi mož Istrabenza",
         "affairs": "Mercator 2005, Istrabenz 2007",
         "outcome": "obsojen v prvem sojenju, leta 2024 v ponovljenem sojenju pravnomočno oproščen"},
        {"name": "Borut Petek", "url": L["nec_vodic"], "role": "nekdanji tajnik v kabinetu predsednika vlade",
         "affairs": "Nova KBM 2005–08, Čista lopata 2008",
         "outcome": "brez pravnomočne obsodbe po objavljenih virih"},
        {"name": "Zoran Stevanović", "url": L["nec_stevanovic"], "role": "predsednik državnega zbora",
         "affairs": "Black Cube 2026, povezave z Dodikovim krogom 2026",
         "outcome": "postopki in preiskave v teku"},
        {"name": "Robert Golob", "url": L["golob"], "role": "predsednik vlade 2022–2026",
         "affairs": "prisluhi 2026, romunska podkupovalna afera prek GENA-I in Gregorja Hudohmeta 2026",
         "outcome": "brez obsodbe; postopki v teku"},
        {"name": "Dominika Švarc Pipan", "url": L["svarc"], "role": "nekdanja ministrica za pravosodje",
         "affairs": "Litijska 51: ovadbe NPU 2025, ovadba ministrstva 2026, zasebne tožbe zaradi domnevnih žalitev",
         "outcome": "ovadbe in postopki v teku"},
        {"name": "Matevž Frangež", "url": L["frangez"], "role": "državni sekretar in kandidat za mariborskega župana",
         "affairs": "razpis agencije Spirit 2025",
         "outcome": "kazenska ovadba, postopek v teku"},
        {"name": "Rok Capl", "url": L["rtv_capl"], "role": "nekdanji direktor agencije Spirit",
         "affairs": "razpis agencije Spirit 2025",
         "outcome": "odstop, razrešitev in ovadba"},
        {"name": "Emilija Stojmenova Duh", "url": L["stojmenova"], "role": "nekdanja ministrica za digitalno preobrazbo",
         "affairs": "prisluhi 2026",
         "outcome": "brez obsodbe; posnetki niso neodvisno verificirani"},
        {"name": "Zdravko Počivalšek", "url": L["pocivalsek"], "role": "nekdanji gospodarski minister",
         "affairs": "Ventilatorji/Geneplanet 2020",
         "outcome": "prvoosumljeni v preiskavi"},
        {"name": "Andrej Lovšin", "url": L["nec_vodic"], "role": "nekdanji prvi mož Intereurope",
         "affairs": "Intereuropa 2007",
         "outcome": "obtožnica zaradi zlorabe položaja"},
        {"name": "Boško Šrot", "url": L["srot"], "role": "nekdanji predsednik uprave Pivovarne Laško",
         "affairs": "Mercator 2005",
         "outcome": "brez pravnomočne obsodbe za to afero"},
        {"name": "Marija Zagožen", "url": L["nec_vodic"], "role": "vodja prodajne komisije pri prodaji SIJ",
         "affairs": "prodaja SIJ 2007",
         "outcome": "nepravilnosti po reviziji računskega sodišča, brez obsodbe"},
        {"name": "Gregor Hudohmet", "url": L["n24_afere"], "role": "nekdanji direktor v GEN-I",
         "affairs": "romunska podkupovalna afera 2026",
         "outcome": "postopek v Romuniji"},
    ],
    "en": [
        {"name": "Janez Janša", "url": L["jansa"], "role": "SDS leader, three-time prime minister",
         "affairs": "Mercator 2005, Imos/Trenta 2005, Nova KBM 2005–08, Patria 2008–15, assets 2013, Prijedor/Đuđić 2018, Black Cube 2026",
         "outcome": "no final corruption conviction; in Patria the judgment was annulled and the case expired in 2015"},
        {"name": "Rok Snežič", "url": L["snezic"], "role": "businessman connected to SDS",
         "affairs": "Prijedor/Đuđić 2018, the Planet TV sale 2020, HSE claims on Bosnia 2021",
         "outcome": "no final corruption conviction in published sources"},
        {"name": "Hilda Tovšak", "url": L["tovsak"], "role": "former Vegrad director and state secretary",
         "affairs": "Čista lopata 2008, gifts for TEŠ-6 2013",
         "outcome": "finally convicted and sentenced to 14 months (Čista lopata, final in 2013)"},
        {"name": "Igor Bavčar", "url": L["bavcar"], "role": "former Istrabenz chief",
         "affairs": "Mercator 2005, Istrabenz 2007",
         "outcome": "convicted at first instance, finally acquitted in the 2024 retrial"},
        {"name": "Borut Petek", "url": L["nec_vodic"], "role": "former secretary in the prime minister's office",
         "affairs": "Nova KBM 2005–08, Čista lopata 2008",
         "outcome": "no final conviction in published sources"},
        {"name": "Zoran Stevanović", "url": L["nec_stevanovic"], "role": "speaker of the national assembly",
         "affairs": "Black Cube 2026, ties to Dodik's circle 2026",
         "outcome": "proceedings and investigations ongoing"},
        {"name": "Robert Golob", "url": L["golob"], "role": "prime minister 2022–2026",
         "affairs": "the 2026 recordings, the Romanian bribery affair via GEN-I and Gregor Hudohmet in 2026",
         "outcome": "no conviction; proceedings ongoing"},
        {"name": "Dominika Švarc Pipan", "url": L["svarc"], "role": "former minister of justice",
         "affairs": "Litijska 51: police complaints 2025, a ministry complaint 2026, private suits over alleged defamation",
         "outcome": "complaints and proceedings ongoing"},
        {"name": "Matevž Frangež", "url": L["frangez"], "role": "state secretary and candidate for mayor of Maribor",
         "affairs": "the Spirit agency tender 2025",
         "outcome": "criminal complaint, proceedings ongoing"},
        {"name": "Rok Capl", "url": L["rtv_capl"], "role": "former director of the Spirit agency",
         "affairs": "the Spirit agency tender 2025",
         "outcome": "resigned, dismissed and reported"},
        {"name": "Emilija Stojmenova Duh", "url": L["stojmenova"], "role": "former minister for digital transformation",
         "affairs": "the 2026 recordings",
         "outcome": "no conviction; the recordings are not independently verified"},
        {"name": "Zdravko Počivalšek", "url": L["pocivalsek"], "role": "former economy minister",
         "affairs": "Ventilators/Geneplanet 2020",
         "outcome": "first suspect in the investigation"},
        {"name": "Andrej Lovšin", "url": L["nec_vodic"], "role": "former Intereuropa chief",
         "affairs": "Intereuropa 2007",
         "outcome": "indicted for abuse of office"},
        {"name": "Boško Šrot", "url": L["srot"], "role": "former chairman of Pivovarna Laško",
         "affairs": "Mercator 2005",
         "outcome": "no final conviction for this affair"},
        {"name": "Marija Zagožen", "url": L["nec_vodic"], "role": "head of the sale commission in the SIJ privatisation",
         "affairs": "the SIJ sale 2007",
         "outcome": "irregularities found by the Court of Audit; no conviction"},
        {"name": "Gregor Hudohmet", "url": L["n24_afere"], "role": "former director at GEN-I",
         "affairs": "the Romanian bribery affair 2026",
         "outcome": "proceedings in Romania"},
    ],
}


def media_sections(lang):
    if lang == "sl":
        return {
            "intro": [
                {"t": "note", "title": "Kako brati ta članek", "text":
                    "To je prvi od dveh člankov. Ta se ukvarja z lastništvom in umestitvijo medijev; drugi, "
                    "*Odmevne korupcijske afere*, se ukvarja s tem, kdo se v aferah pojavlja in kdo jih razkriva. "
                    "Umestitev na kartah ni meritev resnice: temelji na objavljenih analizah vsebine, lastniških "
                    "podatkih iz registrov in dokumentiranih dejanjih lastnikov. Lastništvo pove, kdo bi lahko "
                    "izvajal pritisk; ne pove, kaj uredništvo piše."},
                {"t": "h2", "text": "Na kratko"},
                {"t": "ul", "items": [
                    "**Lastništvo je registrsko dejstvo, naklonjenost ni.** Država ima tri medije v treh različnih pravnih oblikah, "
                    f"tuji kapital štiri, domači podjetniki vrsto dnevnih hiš, desni politični blok pa lastno medijsko skupino ([pregled lastništva]({L['nakratko']})).",
                    "**Na eni osi večina medijev stoji levo od sredine.** Edina objavljena meritev po posameznih medijih — raziskava "
                    "*Raziskava medijske krajine*, naročena na ministrstvu za kulturo — je levosredinske vsebine našla povsod razen na "
                    f"[Nova24tv.si]({L['nova24tv']}). Raziskava je sporna, a je edina, ki je karkoli preštela.",
                    "**Na dveh oseh se slika razcepi.** Tržno usmerjene [Finance]({}) so družbeno liberalne, katoliška [Družina]({}) je "
                    "gospodarsko sredinska in kulturno konservativna. Levi konservativni kvadrant je pri nas prazen.".format(L["finance"], L["druzina"]),
                    "**Asimetrija je v lastništvu, ne v naklonjenosti.** Na desnem polu so lastniki s projektom, v sredini tuji kapital, ki hoče občinstvo in oglaševalski prihodek.",
                    "**Mediji so tudi sami v aferah** — od državnega telekoma, ki je financiral medij SDS, do plakatov, ki jih inšpektorji niso mogli pripisati nikomur. To je tema drugega članka.",
                ]},
            ],
            "body": [
                {"t": "h2", "text": "Kdo je čigav"},
                {"t": "p", "text":
                    "Preden koga umestimo levo ali desno, velja vedeti, kdo ga plačuje. Spodnji seznam sledi lastniškim verigam iz "
                    f"[pregleda lastništva slovenskih medijev]({L['nakratko']}), ki se opira na impresume, sodni register in poročila "
                    "Pod črto ter projekta EurOMo."},
                {"t": "h3", "text": "Država — tri različne pravne oblike"},
                {"t": "ul", "items": [
                    f"[RTV Slovenija]({L['rtv']}) je javni zavod, ustanoviteljica je Republika Slovenija; financira se iz RTV-prispevka, proračuna in oglaševanja.",
                    f"[STA]({L['sta']}) je družba v izključni državni lasti z javno službo, urejeno z zakonom (ZSTAgen-1, februar 2026).",
                    f"[Siol.net]({L['siol']}) je v TSmedii, ki je del [Telekoma Slovenije](https://www.telekom.si/) — državne *poslovne* skupine, ne javne službe. "
                    "Prav ta razlika je pomembna: ista skupina je bila po dokumentih, ki jih je objavil Necenzurirano, vir denarja za medij SDS.",
                ]},
                {"t": "h3", "text": "Tuji kapital"},
                {"t": "ul", "items": [
                    f"[24ur.com, POP TV in Kanal A]({L['24ur']}) — POP TV d.o.o. ← Pro Plus ← CME ← **PPF** (Češka, Daniel Křetínský), posel sklenjen oktobra 2020.",
                    f"[Žurnal24]({L['zurnal24']}) — Styria (Avstrija).",
                    f"[Finance]({L['finance']}) — Bonnier News Business AB, 100 %.",
                    f"[Planet TV](https://planet.tv/) — TV2 Adria d.o.o., fizična oseba **József Vida**; Telekom Slovenije je televizijo septembra 2020 prodal za 5 milijonov evrov.",
                ]},
                {"t": "h3", "text": "Domači zasebni lastniki"},
                {"t": "ul", "items": [
                    f"[Delo, Slovenske novice in Nedelo]({L['delo']}) — Delo mediji d.o.o. ← Delo, medijska hiša d.o.o. ← **FMR d.d.** (lastnik od 2015); tisk in digital sta se septembra 2025 preselila na Delo mediji.",
                    f"[Dnevnik]({L['dnevnik']}) — DNEVNIK d.d., dejanski lastnik **Bojan Petan**; po objavi za leto 2024: DZS 35,1 %, Styria 25,7 %, DZS Investicije 15,9 %, Delo Prodaja 10,4 %.",
                    f"[Večer]({L['vecer']}) — Večer mediji d.o.o., šest domačih delničarjev (Salomon, AM Marketing in Kuster naložbe po 19 %, Curator Nova 17 %, Media Partner 15 %, Eko jeklo 11 %), dejanski lastnik **Miha Klančar**.",
                    f"[Primorske novice]({L['primorske']}) — Media Net d.o.o. 63,3 %, Dnevnik 12,1 %; po poročanju [Info360]({L['info360']}) je Media Net od leta 2026 v lasti Elta Invest 51 % in Curator Nova 49 %.",
                    f"[Svet24]({L['svet24']}) — Media Partner Agencija d.o.o., v ohlapni mreži Media24 okoli Martina Odlazka; Pod črto je leta 2020 dokumentiral povezave, ne ene lastniške verige.",
                    f"[Mladina]({L['mladina']}) — Mladina d.d., dejanski lastnik **Boris Peric**, Transmedio d.o.o. z več kot 5 % deležem.",
                    f"[Reporter]({L['reporter']}) — Reporter Media d.o.o., dejanski lastnik **Tara Milikić**.",
                    f"[Družina]({L['druzina']}) in [Radio Ognjišče]({L['ognjisce']}) — katoliški ustanovi, brez zasebnega podjetniškega lastnika.",
                ]},
                {"t": "h3", "text": "Desni blok — blizu strankam, a v zasebni lasti"},
                {"t": "ul", "items": [
                    f"[Nova24TV]({L['nova24tv']}) — NovaTV24.si d.d.; portal založba Nova hiša d.o.o. Pod črto je leta 2016 dokumentiral, da je bila ustanovitev projekta sprožena s strani SDS, ob drugih delničarjih.",
                    f"[Demokracija]({L['demokracija']}) — Nova obzorja založništvo d.o.o., najstarejši del bloka.",
                    f"[Domovina]({L['domovina']}), [Časnik]({L['casnik']}) in [Info360]({L['info360']}) — skupina Aleša Štrancarja pod okriljem družbe **Mediainvest d.o.o.**, v kateri ima 48 % avstrijski **Panta Rhei** "
                    f"(o [Domovini]({L['domovina_w']}) in [Štrancarju]({L['strancar']})).",
                ]},
                {"t": "h3", "text": "Neodvisni"},
                {"t": "ul", "items": [
                    f"[Necenzurirano]({L['nec']}), [Pod črto]({L['podcrto']}) in [Oštro]({L['ostro']}) ne pripadajo nobenemu polu; preiskujejo vse. Zato jih prva karta ne uvršča na os.",
                ]},
                {"t": "p", "text":
                    "V tem seznamu je strukturna asimetrija, ki je karte ne morejo skriti: na desnem polu so *lastniki s projektom* "
                    "— Štrancar je do konca leta 2025 v medije vložil okoli 2,5 milijona evrov in leto 2025 končal s približno "
                    "400.000 evri izgube —, v sredini pa tuji kapital, ki hoče občinstvo in oglaševalski prihodek, ne vlade."},
                {"t": "h2", "text": "Prva karta: ena os"},
                {"t": "figure", "src": "assets/pen-paper/mediji-os-sl.png",
                 "alt": "Karta slovenskih medijev na eni osi od leve do desne, obarvana po vrsti lastništva",
                 "caption": "Slika 1: kje stojijo slovenski mediji in kdo jih ima v lasti. Umestitev izhaja iz objavljenih analiz vsebine in dokumentiranih dejanj lastnikov; barva označuje lastništvo."},
                {"t": "p", "text":
                    "Karta loči tri pasove: dnevne in poslovne medije, televizijo in javno službo ter tednike in spletne medije. "
                    "Sivi obroč pomeni sporno uvrstitev — in najbolj sporna pika je RTV, ki jo desnica imenuje leva trdnjava, njeni "
                    "zagovorniki pa pluralistično hišo, ki je razkrila tako Litijsko kot Black Cube."},
                {"t": "ul", "items": [
                    "**Levo od sredine** pristanejo Delo, Dnevnik, Večer, Primorske novice, Mladina, RTV in Siol.net — natanko to je tisto, kar očita desnica in kar je izmerila raziskava o medijski krajini.",
                    "**V sredini** so komercialni mediji brez političnega projekta: 24ur.com s POP TV, Žurnal24, Finance, STA.",
                    "**Desno** so Reporter, Družina, Demokracija, Časnik, Domovina, Info360, Nova24TV in Planet TV; pri Planet TV barva opozarja, da je lastnik tuji, linija pa desna.",
                    "**Levo-liberalni pol je tanek**: Mladina in Portalplus. Prav ta tankost je ugotovitev, ne podrobnost.",
                ]},
                {"t": "h2", "text": "Druga karta: dve osi"},
                {"t": "figure", "src": "assets/pen-paper/mediji-dve-osi-sl.png",
                 "alt": "Karta slovenskih medijev na dveh oseh: gospodarska levo-desno in kulturna konservativno-liberalno",
                 "caption": "Slika 2: gospodarstvo in kultura. Vodoravno država proti trgu, navpično konservativno proti liberalnemu. Mali sivi napisi kažejo, kje so stranke."},
                {"t": "p", "text":
                    "Druga os razkrije tisto, kar ena os zamaže. Kulturna konservativnost še ne pomeni tržne desnice in "
                    "tržna desnica še ne pomeni kulturne konservativnosti."},
                {"t": "ul", "items": [
                    f"**Spodnji desni kvadrant ni en sam tabor.** [Družina]({L['druzina']}) in [Radio Ognjišče]({L['ognjisce']}) stojita *levo od tržne osi* — katoliški socialni nauk, ne svobodni trg. "
                    f"[Domovina]({L['domovina_w']}) je gospodarsko zmerna, [Nova24TV]({L['nova24tv']}) najdlje v trgu in naciji.",
                    f"**Zgornji desni kvadrant ima enega prebivalca.** [Finance]({L['finance']}) so tržno usmerjene in družbeno liberalne; po enoosni karti bi jih uvrstili desno, na politični karti pa imajo več skupnega z bralci Dela kot s politiko Nova24TV.",
                    "**Spodaj levo je prazno.** Noben pomembnejši slovenski medij ni gospodarsko levičen in kulturno konservativen. V večini zahodnih sistemov ta kvadrant zaseda delavsko-tradicionalistični ali lokalistični tisk; pri nas ga ni.",
                    "**Dnevniki zasedajo zgornji levi kvadrant**, tabloidi ([Slovenske novice]({}) in [Svet24]({})) pa spodnjega sredinskega: gospodarsko nevtralni, kulturno konservativni, brez političnega projekta.".format(L["delo"], L["svet24"]),
                ]},
                {"t": "p", "text":
                    "Posledica je, da se tabora razlikujeta na obeh oseh hkrati: mediji desnega pola so trg **in** nacionalni "
                    "konservativizem, mediji levega pola prerazdeljevanje **in** kulturni liberalizem. Zato so razprave videti, "
                    "kot da govorijo o različnih stvareh."},
            ],
            "take": [
                {"t": "h2", "text": "Kaj od tega ostane"},
                {"t": "ol", "items": [
                    "**Lastništvo ni uredniška politika.** Češki, avstrijski in švedski lastniki hočejo občinstvo; zasebni lastnik s političnim projektom hoče rezultat. To sta dve različni vrsti pritiska in ju velja ločevati.",
                    "**Merjenje naklonjenosti je mogoče, a je sporno.** Edina objavljena meritev po medijih je naročena raziskava z metodološkimi pomanjkljivostmi. Članek, ki tega ne pove, trdi več, kot ve.",
                    "**Dve osi povesta več kot ena.** Na eni osi so Finance »desno«; na dveh oseh so tržno desno in kulturno liberalno, kar je povsem drugačen medij.",
                    "**Prazni kvadranti so del slike.** Levo-konservativnega tiska pri nas ni, klasično liberalnega pa skoraj ne — to pove več o slovenskem prostoru kot položaj posamezne pike.",
                    "**Lastništvo se še premika.** N1 je šel k skladu Alpac (2026), Primorske novice so v dveh letih zamenjale lastnika dvakrat, Delo je bilo prestrukturirano, Planet TV je od 2020 madžarski.",
                ]},
            ],
            "method": [
                {"t": "h2", "text": "Metodologija in omejitve"},
                {"t": "ul", "items": [
                    "Umestitev na obeh kartah je sinteza objavljenih analiz vsebine, lastniških podatkov in dokumentiranih dejanj lastnikov. Ni meritev in ni ocena kakovosti.",
                    "Raziskava *Raziskava medijske krajine* (Matevž Tomšič, Borut Rončevič, Nuša Erman, Tamara Besednjak) je bila naročena na ministrstvu za kulturo in je zajela deset najbolj obiskanih spletnih mest.",
                    "Lastniški podatki so iz impresumov, sodnega registra in pregleda lastništva; kjer vir navaja povezave in ne lastniške verige, je to v besedilu zapisano.",
                    "Strukturna opozorila (koncentracija, nepregledne verige, državno oglaševanje) so povzeta po projektu EurOMo in CMPF-jevem Media Pluralism Monitor; register lastništva po ZMed-1 od maja 2026 je poskus, da se prvo od tega popravi.",
                    "Afere so tema drugega članka in tam je opisana tudi njihova metoda — zakaj je štetje imenovanj in ne krivde.",
                ]},
            ],
            "sources": [
                {"t": "h2", "text": "Viri"},
                {"t": "sources", "items": [
                    {"label": "nakratko.online: Kdo ima slovenske medije (pregled lastništva, 2. 11. 2026)", "url": L["nakratko"]},
                    {"label": "Wikipedia: Domovina (medij)", "url": L["domovina_w"]},
                    {"label": "Wikipedia: Aleš Štrancar", "url": L["strancar"]},
                    {"label": "Necenzurirano: Vodič po korupcijskih in drugih aferah SDS (20. 2. 2024) — za posle Telekoma in prodajo Planet TV", "url": L["nec_vodic"]},
                ]},
            ],
            "next": [
                {"t": "read", "article": "afere-2026", "label": "Nadaljuj: odmevne korupcijske afere →",
                 "note": "Kdo se v aferah pojavlja najpogosteje, s kakšnim izidom postopka in kateri medij jih je razkril."},
            ],
            "download": [{"t": "download", "label": "Prenesi prvi del kot PDF", "href": "downloads/mediji-in-lastnistvo-sl.pdf"}],
        }

    return {
        "intro": [
            {"t": "note", "title": "How to read this article", "text":
                "This is the first of two pieces. This one is about ownership and where the outlets sit; the second, "
                "*The high-profile corruption affairs*, is about who appears in the affairs and who breaks them. The "
                "placement on the charts is not a measurement of truth: it rests on published content analyses, registry "
                "ownership data and documented acts of owners. Ownership tells you who could exert pressure; it does not "
                "tell you what a newsroom writes."},
            {"t": "h2", "text": "In short"},
            {"t": "ul", "items": [
                "**Ownership is a registry fact; leaning is not.** The state holds three outlets in three legal forms, foreign "
                f"capital holds four, domestic businessmen own most dailies, and the political right owns its own media group ([ownership overview]({L['nakratko']})).",
                "**On a single axis most outlets sit left of centre.** The only published per-outlet measurement — the study "
                "*Raziskava medijske krajine*, commissioned by the ministry of culture — found left-of-centre content everywhere "
                f"except [Nova24tv.si]({L['nova24tv']}). The study is contested, and it is the only one that counted anything.",
                "**On two axes the picture splits.** Market-oriented [Finance]({}) is socially liberal; the Catholic [Družina]({}) is "
                "economically centrist and culturally conservative. The left-conservative quadrant is empty here.".format(L["finance"], L["druzina"]),
                "**The asymmetry is in ownership, not in leaning.** The right pole is made of owners with a project; the centre is foreign capital that wants an audience and advertising revenue.",
                "**The media appear in the affairs themselves** — from the state telecom that financed the SDS outlet to billboards no inspector could attribute to anyone. That is the subject of the second piece.",
            ]},
        ],
        "body": [
            {"t": "h2", "text": "Who owns whom"},
            {"t": "p", "text":
                "Before placing anyone left or right it is worth knowing who pays them. The list below follows the ownership "
                f"chains in the [overview of Slovenian media ownership]({L['nakratko']}), which draws on mastheads, the court register "
                "and reporting by Pod črto and the EurOMo project."},
            {"t": "h3", "text": "The state — three different legal forms"},
            {"t": "ul", "items": [
                f"[RTV Slovenija]({L['rtv']}) is a public institution founded by the Republic of Slovenia; funded by the licence fee, the budget and advertising.",
                f"[STA]({L['sta']}) is a company in sole state ownership with a public-service remit set by law (ZSTAgen-1, February 2026).",
                f"[Siol.net]({L['siol']}) sits inside TSmedia, part of [Telekom Slovenije](https://www.telekom.si/) — a state-owned *business* group, not a public service. "
                "That distinction matters: the same group was, according to documents published by Necenzurirano, a source of money for the SDS media.",
            ]},
            {"t": "h3", "text": "Foreign capital"},
            {"t": "ul", "items": [
                f"[24ur.com, POP TV and Kanal A]({L['24ur']}) — POP TV d.o.o. ← Pro Plus ← CME ← **PPF** (Czech, Daniel Křetínský), deal closed in October 2020.",
                f"[Žurnal24]({L['zurnal24']}) — Styria (Austria).",
                f"[Finance]({L['finance']}) — Bonnier News Business AB, 100 %.",
                f"[Planet TV](https://planet.tv/) — TV2 Adria d.o.o., natural person **József Vida**; Telekom Slovenije sold the broadcaster in September 2020 for 5 million euros.",
            ]},
            {"t": "h3", "text": "Domestic private owners"},
            {"t": "ul", "items": [
                f"[Delo, Slovenske novice and Nedelo]({L['delo']}) — Delo mediji d.o.o. ← Delo, medijska hiša d.o.o. ← **FMR d.d.** (owner since 2015); print and digital moved to Delo mediji in September 2025.",
                f"[Dnevnik]({L['dnevnik']}) — DNEVNIK d.d., beneficial owner **Bojan Petan**; 2024 filing: DZS 35.1 %, Styria 25.7 %, DZS Investicije 15.9 %, Delo Prodaja 10.4 %.",
                f"[Večer]({L['vecer']}) — Večer mediji d.o.o., six domestic shareholders (Salomon, AM Marketing and Kuster naložbe 19 % each, Curator Nova 17 %, Media Partner 15 %, Eko jeklo 11 %), beneficial owner **Miha Klančar**.",
                f"[Primorske novice]({L['primorske']}) — Media Net d.o.o. 63.3 %, Dnevnik 12.1 %; according to [Info360]({L['info360']}), Media Net has since 2026 been owned by Elta Invest 51 % and Curator Nova 49 %.",
                f"[Svet24]({L['svet24']}) — Media Partner Agencija d.o.o., inside the loose Media24 network around Martin Odlazek; Pod črto documented connections in 2020, not a single chain.",
                f"[Mladina]({L['mladina']}) — Mladina d.d., beneficial owner **Boris Peric**, Transmedio d.o.o. holding more than 5 %.",
                f"[Reporter]({L['reporter']}) — Reporter Media d.o.o., beneficial owner **Tara Milikić**.",
                f"[Družina]({L['druzina']}) and [Radio Ognjišče]({L['ognjisce']}) — Catholic institutions without a private business owner.",
            ]},
            {"t": "h3", "text": "The right-wing bloc — party-adjacent, privately owned"},
            {"t": "ul", "items": [
                f"[Nova24TV]({L['nova24tv']}) — NovaTV24.si d.d.; the portal is published by Nova hiša d.o.o. Pod črto documented in 2016 that the project was initiated by SDS, alongside other shareholders.",
                f"[Demokracija]({L['demokracija']}) — Nova obzorja založništvo d.o.o., the oldest part of the bloc.",
                f"[Domovina]({L['domovina']}), [Časnik]({L['casnik']}) and [Info360]({L['info360']}) — Aleš Štrancar's group under **Mediainvest d.o.o.**, 48 % of which is held by the Austrian **Panta Rhei** "
                f"(on [Domovina]({L['domovina_w']}) and [Štrancar]({L['strancar']})).",
            ]},
            {"t": "h3", "text": "The independent"},
            {"t": "ul", "items": [
                f"[Necenzurirano]({L['nec']}), [Pod črto]({L['podcrto']}) and [Oštro]({L['ostro']}) belong to no pole; they investigate all of them, which is why the first chart leaves them off the axis.",
            ]},
            {"t": "p", "text":
                "The list carries a structural asymmetry the charts cannot hide: the right pole is made of *owners with a project* "
                "— by the end of 2025 Štrancar had put some 2.5 million euros into his outlets and posted a loss of about 400,000 "
                "euros for that year — while the centre is foreign capital that wants an audience and advertising revenue, not a government."},
            {"t": "h2", "text": "Chart one: a single axis"},
            {"t": "figure", "src": "assets/pen-paper/media-axis-en.png",
             "alt": "Slovenian media on a single left-to-right axis, coloured by ownership type",
             "caption": "Figure 1: where Slovenian outlets sit and who owns them. Placement follows published content analyses and documented acts of owners; colour marks ownership."},
            {"t": "p", "text":
                "The chart separates three lanes: dailies and business press, television and public service, weeklies and online. "
                "A grey ring marks a contested placement — and the most contested dot is RTV, which the right calls a left fortress "
                "while its defenders describe a pluralist house that broke both Litijska and Black Cube."},
            {"t": "ul", "items": [
                "**Left of centre** land Delo, Dnevnik, Večer, Primorske novice, Mladina, RTV and Siol.net — exactly what the right complains about and what the media-landscape study measured.",
                "**In the centre** are commercial outlets without a political project: 24ur.com with POP TV, Žurnal24, Finance, STA.",
                "**On the right** are Reporter, Družina, Demokracija, Časnik, Domovina, Info360, Nova24TV and Planet TV; at Planet TV the colour warns that the owner is foreign while the line is right.",
                "**The liberal-left pole is thin**: Mladina and Portalplus. That thinness is a finding, not a detail.",
            ]},
            {"t": "h2", "text": "Chart two: two axes"},
            {"t": "figure", "src": "assets/pen-paper/media-compass-en.png",
             "alt": "Slovenian media on two axes: economic left-right and cultural conservative-liberal",
             "caption": "Figure 2: economics and culture. Horizontal state against market, vertical conservative against liberal. Small grey names show where the parties sit."},
            {"t": "p", "text":
                "The second axis reveals what one axis smears: cultural conservatism does not imply a market right, and a market "
                "right does not imply cultural conservatism."},
            {"t": "ul", "items": [
                f"**The lower-right quadrant is not one camp.** [Družina]({L['druzina']}) and [Radio Ognjišče]({L['ognjisce']}) sit *left of the market axis* — Catholic social teaching, not the free market. "
                f"[Domovina]({L['domovina_w']}) is economically moderate; [Nova24TV]({L['nova24tv']}) is furthest into market and nation.",
                f"**The upper-right quadrant has one occupant.** [Finance]({L['finance']}) is market-oriented and socially liberal; a single-axis chart files it right, while on the political map it shares more with Delo's readers than with Nova24TV's politics.",
                "**The lower left is empty.** No significant Slovenian outlet is economically left and culturally conservative. In most Western systems that quadrant holds a labour-traditionalist or localist press; here it does not exist.",
                "**The dailies occupy the upper left**, while the tabloids ([Slovenske novice]({}) and [Svet24]({})) sit in the lower centre: economically neutral, culturally conservative, without a political project.".format(L["delo"], L["svet24"]),
            ]},
            {"t": "p", "text":
                "The consequence is that the two camps differ on both axes at once: the media of the right pole are market **and** "
                "national-conservative, the media of the left pole redistributive **and** culturally liberal. That is why the "
                "arguments look as if they are about different things."},
        ],
        "take": [
            {"t": "h2", "text": "What stays with you"},
            {"t": "ol", "items": [
                "**Ownership is not editorial policy.** Czech, Austrian and Swedish owners want an audience; a private owner with a political project wants an outcome. Those are two different kinds of pressure.",
                "**Leaning can be measured, but the measurement is contested.** The only published per-outlet measurement is a commissioned study with methodological weaknesses. An article that does not say so claims more than it knows.",
                "**Two axes say more than one.** On one axis Finance is \"right\"; on two it is market-right and culturally liberal, which is a different outlet altogether.",
                "**The empty quadrants are part of the picture.** There is no left-conservative press here and almost no classical-liberal one — that says more about the country than the position of any single dot.",
                "**Ownership is still moving.** N1 went to the Alpac fund (2026), Primorske novice changed owners twice in two years, Delo was restructured, Planet TV has been Hungarian since 2020.",
            ]},
        ],
        "method": [
            {"t": "h2", "text": "Method and limits"},
            {"t": "ul", "items": [
                "The placement in both charts is a synthesis of published content analyses, ownership data and documented acts of owners. It is not a measurement and not a quality rating.",
                "The study *Raziskava medijske krajine* (Matevž Tomšič, Borut Rončevič, Nuša Erman, Tamara Besednjak) was commissioned by the ministry of culture and covered the ten most-visited sites.",
                "Ownership data come from mastheads, the court register and the ownership overview; where a source describes connections rather than ownership chains, the text says so.",
                "The structural warnings (concentration, opaque chains, state advertising) are those of the EurOMo project and the CMPF Media Pluralism Monitor; the ownership register under ZMed-1 from May 2026 is an attempt to fix the first of them.",
                "The affairs are the subject of the second piece, which also explains why its count is of appearances rather than of guilt.",
            ]},
        ],
        "sources": [
            {"t": "h2", "text": "Sources"},
            {"t": "sources", "items": [
                {"label": "nakratko.online: who owns Slovenian media (ownership overview, 2 Nov 2026)", "url": L["nakratko"]},
                {"label": "Wikipedia: Domovina (media outlet)", "url": L["domovina_w"]},
                {"label": "Wikipedia: Aleš Štrancar", "url": L["strancar"]},
                {"label": "Necenzurirano: a guide to the corruption and other affairs of SDS (20 Feb 2024) — for the Telekom business and the Planet TV sale", "url": L["nec_vodic"]},
            ]},
        ],
        "next": [
            {"t": "read", "article": "afere-2026", "label": "Continue: the high-profile corruption affairs →",
             "note": "Who appears most often in the affairs, with what outcome, and which outlet broke them."},
        ],
        "download": [{"t": "download", "label": "Download part one as a PDF", "href": "downloads/media-ownership-en.pdf"}],
    }


def affairs_sections(lang):
    if lang == "sl":
        return {
            "intro": [
                {"t": "note", "title": "Kako brati ta članek", "text":
                    "To je drugi od dveh člankov. Prvi, *Kdo ima slovenske medije*, se ukvarja z lastništvom in umestitvijo; ta se "
                    "ukvarja z odmevnimi korupcijskimi aferami: kdo se v njih pojavlja najpogosteje, s kakšnim izidom postopka in "
                    "kateri medij jih je razkril. Pojavljanje v aferi ni dokaz krivde, zato je pri vsakem imenu zapisan izid."},
                {"t": "h2", "text": "Na kratko"},
                {"t": "ul", "items": [
                    f"**Štetje temelji na dveh objavljenih kanonih.** [Necenzurirano]({L['nec_vodic']}) sestavlja seznam afer SDS od leta 2005, "
                    f"[Nova24TV]({L['n24_afere']}) seznam afer vlade Roberta Goloba od leta 2022; dodani so postopki, o katerih poročajo RTV, N1 in Delo.",
                    "**Najpogosteje se pojavi Janez Janša — v sedmih aferah**, a le ena od njih je po letu 2022. Sledi Rok Snežič s tremi, po dve pa imajo Bavčar, Petek, Tovšak, Stevanović in Golob.",
                    "**Pravnomočno obsojena je ena oseba od šestnajstih.** Hilda Tovšak je edina s pravnomočno obsodbo; v Patrii je bila sodba razveljavljena in zadeva je leta 2015 zastarala, Bavčar je bil leta 2024 pravnomočno oproščen.",
                    "**Okno opazovanja ni simetrično.** Sedem afer v dvajsetih letih ni primerljivo z dvema v štirih, zato ima karta poseben stolpec »od 2022«.",
                    "**Afere so medijsko orodje obeh polov.** Ista afera ima v enem bloku vlogo dokaza, v drugem vlogo političnega lova.",
                ]},
            ],
            "body": [
                {"t": "h2", "text": "Kdo se v aferah pojavlja najpogosteje"},
                {"t": "figure", "src": "assets/pen-paper/korupcija-sl.png",
                 "alt": "Vodoravni stolpci: osebe po številu afer, v katerih so imenovane, z izidom postopka",
                 "caption": "Slika 1: število odmevnih afer (2005–2026) po osebah, z izidom postopka. Pravnomočna obsodba je označena s polno piko."},
                {"t": "p", "text":
                    "V seznam so uvrščena le imena, katerih status je bilo mogoče preveriti v vsaj dveh virih; dva kandidata sta "
                    "zato odpadla — eden je bil v vzporednem postopku oproščen, za drugega ni bilo uporabnega vira. Pri vsakem "
                    "imenu je zapisano, v katerih aferah se pojavi in kako se je postopek končal."},
                {"t": "people", "items": PEOPLE["sl"]},
                {"t": "p", "text":
                    "Izidi so pomembnejši od lestvice. **Pravnomočno obsojena je ena oseba od šestnajstih.** V aferi Patria je bil "
                    f"Janša junija 2013 obsojen na dve leti zapora, višje sodišče je sodbo aprila 2014 potrdilo, ustavno sodišče pa jo je "
                    f"aprila 2015 razveljavilo v celoti; 4. septembra 2015 je zadeva [uradno zastarala]({L['patria_w']}). Bavčar je bil "
                    f"obsojen in je zapor prestal, a je bil leta 2024 [pravnomočno oproščen]({L['rtv_bavcar']})."},
                {"t": "p", "text":
                    f"Okno opazovanja ni simetrično in to je treba povedati naglas: afere desnega pola spremlja Necenzurirano od leta 2005, "
                    "afere vlade Roberta Goloba pa šele od leta 2022. Sedem afer v dvajsetih letih ni primerljivo z dvema v štirih. "
                    f"Zato karta meri pozornost medijev in število postopkov, ne krivde — kar potrjuje tudi statistika: KPK je leta 2024 "
                    f"prejela 844 prijav ([letno poročilo]({L['kpk2025']})), pravnomočnih obsodb za korupcijo iz tega skoraj ni."},
                {"t": "h2", "text": "Kdo afere razkriva"},
                {"t": "ul", "items": [
                    f"**[Necenzurirano]({L['nec']})** drži dvajsetletni lok od Mercatorja do Black Cube; to je edini medij, ki je afere enega pola spremljal skozi vse vlade.",
                    f"**[Nova24TV]({L['n24_afere']})** je zgradil zrcalni kanon za Golobovo vlado: Litijska, prisluhi, GEN-I, Spirit in sodne postopke zoper Švarc Pipan.",
                    f"**[Pod črto]({L['podcrto']})** ne dela seznamov po imenih, ampak sistemske analize: kako javna naročila izločajo konkurenco in kako redko sumi pridejo do sodišča.",
                    f"**[RTV]({L['rtv']}), [Delo]({L['delo']}) in [N1]({L['n1_litijska']})** pokrivajo postopke, ko zadeve dobijo uradno pot — od [ovadb NPU v zadevi Litijska]({L['rtv_litijska']}) do [preiskave afere Black Cube]({L['rtv_blackcube']}).",
                ]},
                {"t": "p", "text":
                    "Ista afera ima v dveh blokih nasprotno funkcijo. Litijska je pri "
                    f"[Nova24TV]({L['n24_litijska']}) dokaz korupcije Golobove vlade, pri [N1]({L['n1_litijska']}) in RTV pa zapletena "
                    f"zgodba o notranjih sporih na ministrstvu, pri kateri je KPK ugotovil sum korupcije in je računsko sodišče potrdilo "
                    f"[kršitve zakona o javnih financah]({L['dem_litijska']}). Oboje je delno res in nobeno ni cela slika."},
                {"t": "note", "title": "Prisluhi 2026", "text":
                    "Posnetki, objavljeni na portalu anti-corruption2026.com, imajo neznanega izdajatelja in niso bili neodvisno "
                    "verificirani. V tem članku so navedeni kot trditev vira, ne kot dejstvo."},
                {"t": "h2", "text": "Mediji sami v aferah"},
                {"t": "ul", "items": [
                    f"**Telekom Slovenije → Nova24TV (2020–2022).** Državni telekom je po dokumentih, ki jih je objavil Necenzurirano, financiral propagandni aparat SDS. Pomembno zato, ker je [Siol.net]({L['siol']}) v isti skupini: državni telekom je hkrati lastnik medija in vir denarja za strankarski medij.",
                    "**Prodaja Planet TV (2020).** Telekom je televizijo prodal družbi TV2 Adria za 5 milijonov evrov; v aferi so bili objavljeni Snežičeva sporočila in izginuli dokumenti.",
                    "**Madžarsko financiranje propagandnega aparata SDS (2017–2022)** — isti lok: Nova24TV, Nova hiša, madžarski kapital.",
                    f"**Štrancarjev krog.** Plakati ACOQ19 in ACOQ10, povezani s [Štrancarjem]({L['strancar']}), so vsebovali proti-Golobove in kampanjske slogane; računsko sodišče, notranja inšpekcija in mestni inšpektorji so se izrekli za nepristojne. To ni obsodba, je pa dokumentiran vzorec: plačana kampanja zunaj evidence.",
                    "**STA.** Janša je bil leta 2024 pravnomočno obsojen zaradi obrekovanja nekdanjega direktorja STA Bojana Veselinoviča. Ni korupcija, je pa del slike o odnosu do javnega medija.",
                    "**RTV.** Čistke vodstev v obe smeri; hkrati institucija, ki je razkrila Litijsko in Black Cube.",
                    "**Brez dokumentiranih afer po objavljenih virih:** Pro Plus, Delo, Dnevnik, Večer, Primorske novice, Finance, Mladina, Družina, Radio Ognjišče, Žurnal24, Reporter in Demokracija. Tudi to je treba zapisati, sicer seznam deluje kot obtožnica.",
                ]},
            ],
            "take": [
                {"t": "h2", "text": "Kaj od tega ostane"},
                {"t": "ol", "items": [
                    "**Afere so medijsko orodje.** Vsak pol ima svoj kanon in svojo rabo iste afere. Bralcu to ne pomaga ugotoviti, kaj se je zgodilo — pomaga mu le, če ve, kdo mu pripoveduje.",
                    "**Pravnomočnih obsodb je manj, kot je afer.** Zato je treba pri vsakem imenu ločiti med ugotovitvijo institucije, pravnomočno sodbo, ovadbo in nepotrjenim posnetkom.",
                    "**Najpogostejše ime ni najbolj krivo ime.** Janša se pojavi v sedmih aferah, a je v eni sami pravnomočno obsojen — in to zaradi obrekovanja, ne korupcije.",
                    "**Okno opazovanja določa lestvico.** Kdor šteje dvajset let, dobi drugačen vrstni red kot tisti, ki šteje štiri.",
                    "**Mediji niso opazovalci, so udeleženci.** Državni telekom je financiral strankarski medij; plakati so bili plačani zunaj evidence. To je del iste slike kot afere same.",
                ]},
            ],
            "method": [
                {"t": "h2", "text": "Metodologija in omejitve"},
                {"t": "ul", "items": [
                    "Štejejo se objavljene afere, v katerih je oseba imenovana, po dveh objavljenih kanonih ter po arhivih RTV, N1 in Dela; ne šteje se krivda.",
                    "V seznam so uvrščena le imena, katerih status je bilo mogoče preveriti v vsaj dveh virih. Kjer vir navaja sum, je zapisan sum; kjer navaja obsodbo, je zapisan izid postopka.",
                    "Okno opazovanja je 2005–2026 in ni simetrično: kanon desnice je star dvajset let, kanon Golobove vlade štiri. Zato je v karti stolpec »od 2022«.",
                    "Prisluhi, objavljeni na anti-corruption2026.com, niso neodvisno verificirani in so navedeni kot trditev vira.",
                    "Lastniški kontekst medijev, ki se v aferah pojavijo, je opisan v prvem članku, *Kdo ima slovenske medije*.",
                ]},
            ],
            "sources": [
                {"t": "h2", "text": "Viri"},
                {"t": "sources", "items": [
                    {"label": "Necenzurirano: Vodič po korupcijskih in drugih aferah SDS (20. 2. 2024)", "url": L["nec_vodic"]},
                    {"label": "Nova24TV: [Afere] Golob, Švarc Pipan, Stojmenova Duh (20. 10. 2026)", "url": L["n24_afere"]},
                    {"label": "Necenzurirano: Stevanović v mreži Dodikovih tajkunov (30. 10. 2026)", "url": L["nec_stevanovic"]},
                    {"label": "RTV: Čista lopata — Tovšakova, Črnigoj in Zidar obsojeni (30. 3. 2012)", "url": L["rtv_cista"]},
                    {"label": "RTV: Bavčar in Golubić pravnomočno oproščena (28. 2. 2024)", "url": L["rtv_bavcar"]},
                    {"label": "Wikipedia: Afera Patria (Slovenija)", "url": L["patria_w"]},
                    {"label": "RTV: NPU v zadevi Litijska podal več kazenskih ovadb (31. 3. 2025)", "url": L["rtv_litijska"]},
                    {"label": "N1: Švarc Pipan ovadeni namenili novo funkcijo (18. 11. 2026)", "url": L["n1_litijska"]},
                    {"label": "Nova24TV: Ovadba Švarc Pipanove (15. 11. 2026)", "url": L["n24_litijska"]},
                    {"label": "Demokracija: Navzkrižja interesov na ministrstvu za pravosodje (13. 10. 2024)", "url": L["dem_litijska"]},
                    {"label": "RTV: Kakšne dokaze o aferi Black Cube imajo preiskovalci (16. 4. 2026)", "url": L["rtv_blackcube"]},
                    {"label": "N1: Kaj je znanega o podjetju Black Cube (16. 3. 2026)", "url": L["n1_blackcube"]},
                    {"label": "RTV: Zadeva Spirit — mreža podjetij vodi do Banjaluke in Roka Snežiča", "url": L["rtv_spirit"]},
                    {"label": "RTV: Rok Capl razrešen (2025)", "url": L["rtv_capl"]},
                    {"label": "KPK: Letno poročilo 2025", "url": L["kpk2025"]},
                    {"label": "KPK: Letno poročilo 2024", "url": L["kpk2024"]},
                    {"label": "nakratko.online: Kdo ima slovenske medije (pregled lastništva, 2. 11. 2026)", "url": L["nakratko"]},
                ]},
            ],
            "next": [
                {"t": "read", "article": "mediji-2026", "label": "← Nazaj: kdo ima slovenske medije",
                 "note": "Lastniške verige, ena os in dve osi — prvi od dveh člankov."},
            ],
            "download": [{"t": "download", "label": "Prenesi drugi del kot PDF", "href": "downloads/korupcijske-afere-sl.pdf"}],
        }

    return {
        "intro": [
            {"t": "note", "title": "How to read this article", "text":
                "This is the second of two pieces. The first, *Who owns Slovenian media*, is about ownership and placement; "
                "this one is about the high-profile corruption affairs: who appears in them most often, with what outcome, and "
                "which outlet broke them. Appearing in an affair is not proof of guilt, so each name carries the outcome of "
                "the proceedings."},
            {"t": "h2", "text": "In short"},
            {"t": "ul", "items": [
                f"**The count rests on two published canons.** [Necenzurirano]({L['nec_vodic']}) has listed the affairs of SDS since 2005, "
                f"[Nova24TV]({L['n24_afere']}) the affairs of Robert Golob's government since 2022; proceedings reported by RTV, N1 and Delo are added.",
                "**Janez Janša appears most often — in seven affairs**, though only one of them is after 2022. Rok Snežič follows with three; Bavčar, Petek, Tovšak, Stevanović and Golob have two each.",
                "**One person of sixteen has a final conviction.** Hilda Tovšak is the only one; in Patria the judgment was annulled and the case expired in 2015, and Bavčar was finally acquitted in 2024.",
                "**The observation window is not symmetric.** Seven affairs in twenty years is not comparable to two in four, which is why the chart carries a separate \"since 2022\" column.",
                "**The affairs are a media tool of both poles.** The same affair is proof in one bloc and a political hunt in the other.",
            ]},
        ],
        "body": [
            {"t": "h2", "text": "Who appears most often in the affairs"},
            {"t": "figure", "src": "assets/pen-paper/korupcija-en.png",
             "alt": "Horizontal bars: people by the number of affairs they are named in, with the outcome of proceedings",
             "caption": "Figure 1: the number of high-profile affairs (2005–2026) per person, with the outcome. A filled dot marks a final conviction."},
            {"t": "p", "text":
                "Only names whose status could be checked in at least two sources are listed; two candidates were dropped for that "
                "reason — one acquitted in a parallel proceeding, the other without a usable source. Each entry states which "
                "affairs the person appears in and how the proceedings ended."},
            {"t": "people", "items": PEOPLE["en"]},
            {"t": "p", "text":
                "The outcomes matter more than the ranking. **One person of sixteen has a final conviction.** In the Patria case "
                f"Janša was sentenced in June 2013 to two years, the higher court confirmed the judgment in April 2014, and the "
                f"constitutional court annulled it in full in April 2015; on 4 September 2015 the case [expired]({L['patria_w']}). "
                f"Bavčar was convicted and served his sentence, then was [finally acquitted]({L['rtv_bavcar']}) in 2024."},
            {"t": "p", "text":
                "The observation window is not symmetric and this deserves saying out loud: Necenzurirano has followed the affairs of "
                "the right pole since 2005, while the affairs of Robert Golob's government are only four years old. Seven affairs in "
                f"twenty years is not comparable to two in four. The chart therefore measures media attention and the number of "
                f"proceedings, not guilt — which the statistics bear out: the anti-corruption commission received 844 reports in "
                f"2024 ([annual report]({L['kpk2025']})), and final corruption convictions from that are almost nil."},
            {"t": "h2", "text": "Who breaks the affairs"},
            {"t": "ul", "items": [
                f"**[Necenzurirano]({L['nec']})** holds the twenty-year arc from Mercator to Black Cube; it is the only outlet that followed one pole's affairs through every government.",
                f"**[Nova24TV]({L['n24_afere']})** built the mirror canon for Golob's government: Litijska, the recordings, GEN-I, Spirit and the court proceedings against Švarc Pipan.",
                f"**[Pod črto]({L['podcrto']})** does not publish lists of names but systemic analyses: how public tenders exclude competition and how rarely suspicions reach a court.",
                f"**[RTV]({L['rtv']}), [Delo]({L['delo']}) and [N1]({L['n1_litijska']})** cover the proceedings once a case becomes official — from the [police complaints in Litijska]({L['rtv_litijska']}) to the [Black Cube investigation]({L['rtv_blackcube']}).",
            ]},
            {"t": "p", "text":
                "The same affair plays a different role in each bloc. For "
                f"[Nova24TV]({L['n24_litijska']}) Litijska is proof of corruption in Golob's government; for [N1]({L['n1_litijska']}) and RTV it is a "
                f"complicated story of internal conflict at the ministry, in which the anti-corruption commission found a suspicion of "
                f"corruption and the Court of Audit confirmed [breaches of the public finances act]({L['dem_litijska']}). Both are partly true and neither is the whole picture."},
            {"t": "note", "title": "The 2026 recordings", "text":
                "The recordings published on anti-corruption2026.com have an undisclosed publisher and were not independently "
                "verified. In this article they are cited as a source's claim, not as fact."},
            {"t": "h2", "text": "The media themselves in the affairs"},
            {"t": "ul", "items": [
                f"**Telekom Slovenije → Nova24TV (2020–2022).** According to documents published by Necenzurirano, the state telecom financed the SDS propaganda apparatus. It matters because [Siol.net]({L['siol']}) sits in the same group: the state telecom is both the owner of an outlet and a source of money for a party outlet.",
                "**The Planet TV sale (2020).** Telekom sold the broadcaster to TV2 Adria for 5 million euros; the affair produced Snežič's messages and documents that went missing.",
                "**Hungarian financing of the SDS propaganda apparatus (2017–2022)** — the same arc: Nova24TV, Nova hiša, Hungarian capital.",
                f"**Štrancar's circle.** The ACOQ19 and ACOQ10 billboards linked to [Štrancar]({L['strancar']}) carried anti-Golob and campaign slogans; the Court of Audit, the internal inspectorate and municipal inspectors all declared themselves not competent. That is not a conviction, but it is a documented pattern: a paid campaign outside the books.",
                "**STA.** In 2024 Janša was finally convicted of defaming the former STA director Bojan Veselinovič. Not corruption, but part of the picture of how a public broadcaster is treated.",
                f"**RTV.** Purges of management in both directions; at the same time the institution that broke Litijska and Black Cube.",
                "**No documented affairs in published sources:** Pro Plus, Delo, Dnevnik, Večer, Primorske novice, Finance, Mladina, Družina, Radio Ognjišče, Žurnal24, Reporter and Demokracija. This has to be written down, or the list reads as an indictment.",
            ]},
        ],
        "take": [
            {"t": "h2", "text": "What stays with you"},
            {"t": "ol", "items": [
                "**The affairs are a media tool.** Each pole keeps its own canon and its own use of the same affair. That does not help a reader learn what happened — it only helps if they know who is telling them.",
                "**There are fewer final convictions than affairs.** So each name needs the line drawn between an institution's finding, a final judgment, a criminal complaint and an unverified recording.",
                "**The most frequent name is not the most guilty name.** Janša appears in seven affairs and has a final conviction in one — for defamation, not corruption.",
                "**The window sets the ranking.** Count twenty years and you get one order; count four and you get another.",
                "**The media are participants, not observers.** The state telecom financed a party outlet; billboards were paid for outside the books. That belongs to the same picture as the affairs themselves.",
            ]},
        ],
        "method": [
            {"t": "h2", "text": "Method and limits"},
            {"t": "ul", "items": [
                "The count is of published affairs in which a person is named, taken from two published canons and the archives of RTV, N1 and Delo; it is not a count of guilt.",
                "Only names whose status could be checked in at least two sources are listed. Where a source describes a suspicion, a suspicion is written; where it reports a conviction, the outcome is written.",
                "The window is 2005–2026 and is not symmetric: the canon of the right is twenty years old, the canon of Golob's government four. Hence the \"since 2022\" column in the chart.",
                "The recordings published on anti-corruption2026.com are not independently verified and are cited as a source's claim.",
                "The ownership context of the outlets that appear in the affairs is in the first piece, *Who owns Slovenian media*.",
            ]},
        ],
        "sources": [
            {"t": "h2", "text": "Sources"},
            {"t": "sources", "items": [
                {"label": "Necenzurirano: a guide to the corruption and other affairs of SDS (20 Feb 2024)", "url": L["nec_vodic"]},
                {"label": "Nova24TV: [Affairs] Golob, Švarc Pipan, Stojmenova Duh (20 Oct 2026)", "url": L["n24_afere"]},
                {"label": "Necenzurirano: Stevanović in the web of Dodik's tycoons (30 Oct 2026)", "url": L["nec_stevanovic"]},
                {"label": "RTV: Čista lopata — Tovšak, Črnigoj and Zidar convicted (30 Mar 2012)", "url": L["rtv_cista"]},
                {"label": "RTV: Bavčar and Golubić finally acquitted (28 Feb 2024)", "url": L["rtv_bavcar"]},
                {"label": "Wikipedia: the Patria affair", "url": L["patria_w"]},
                {"label": "RTV: police file several criminal complaints in Litijska (31 Mar 2025)", "url": L["rtv_litijska"]},
                {"label": "N1: Švarc Pipan, under complaint, given a new post (18 Nov 2026)", "url": L["n1_litijska"]},
                {"label": "Nova24TV: the complaint against Švarc Pipan (15 Nov 2026)", "url": L["n24_litijska"]},
                {"label": "Demokracija: conflicts of interest at the ministry of justice (13 Oct 2024)", "url": L["dem_litijska"]},
                {"label": "RTV: what evidence do investigators have in Black Cube (16 Apr 2026)", "url": L["rtv_blackcube"]},
                {"label": "N1: what is known about Black Cube (16 Mar 2026)", "url": L["n1_blackcube"]},
                {"label": "RTV: the Spirit case — a web of companies leads to Banja Luka and Rok Snežič", "url": L["rtv_spirit"]},
                {"label": "RTV: Rok Capl dismissed (2025)", "url": L["rtv_capl"]},
                {"label": "KPK: annual report 2025", "url": L["kpk2025"]},
                {"label": "KPK: annual report 2024", "url": L["kpk2024"]},
                {"label": "nakratko.online: who owns Slovenian media (ownership overview, 2 Nov 2026)", "url": L["nakratko"]},
            ]},
        ],
        "next": [
            {"t": "read", "article": "mediji-2026", "label": "← Back: who owns Slovenian media",
             "note": "Ownership chains, one axis and two axes — the first of the two pieces."},
        ],
        "download": [{"t": "download", "label": "Download part two as a PDF", "href": "downloads/corruption-affairs-en.pdf"}],
    }



def essay_sections(lang):
    """The commentary: first person, one citizen, the same facts as the verification — and the argument
    that the failure is not the clause but the distance between the clause and the person it acts on."""
    if lang == "sl":
        return {
            "intro": [
                {"t": "note", "title": "Kaj je to", "text":
                    "To je komentar, ne poročilo. Vsaka številka in vsak citat v njem je preverjen v izvirnem besedilu Uredbe "
                    "2025/1707 v Uradnem listu EU; mnenje o njih je moje. Povezave do izvirnika so na koncu."},
                {"t": "h2", "text": "Kako sem prišel do tega"},
                {"t": "p", "text":
                    "Dobil sem posnetek dveh strani Uradnega lista Evropske unije, prečrtanih z rumenim in roza. Na levi piše, da mora "
                    "imeti vozilo »prisilno metodo«, s katero naj bi zagotovili, da se okvare izpušnega sistema popravijo; na desni, "
                    "da proizvajalec izbere eno od štirih možnosti, ki se končajo tako, da avto ne vžge več."},
                {"t": "p", "text":
                    "Moj prvi odziv je bil, da je to ponarejeno. Takšne stvari krožijo; nekdo obarva tri povedi in doda svoj naslov. "
                    "Zato sem poiskal izvirnik — in izvirnik je resničen. Uredba Komisije (EU) 2025/1707 z dne 25. julija 2025, "
                    "objavljena v Uradnem listu 5. septembra 2025, vsebuje natanko te povedi, z istimi številkami. Nobena črka ni "
                    "bila dodana in nobena vzeta."},
                {"t": "p", "text":
                    "In prav to me moti. Ne da si Evropa postavlja pravila — to je njeno delo. Moti me, da sem moral dvomiti v "
                    "ponaredek, da bi izvedel, kaj velja za moj avto, in da sem moral v Uradni list, da bi izvedel, da ne gre za "
                    "zaroto, ampak za aneks k uredbi, ki je nihče ni prebral."},
                {"t": "figure", "src": "assets/pen-paper/obm-2025-1707.jpg",
                 "alt": "Dve strani Uradnega lista EU z Uredbo 2025/1707, z rumenimi in roza oznakami",
                 "caption": "Posnetek, ki sem ga dobil: strani Uradnega lista EU z Uredbo 2025/1707 z dne 5. 9. 2025. Obarve niso moje — dodal jih je pošiljatelj. Klikni za polno velikost. Vir: Uradni list EU, © Evropska unija, 2025; ponovna uporaba dokumentov EU je dovoljena z navedbo vira."},
            ],
            "body": [
                {"t": "h2", "text": "Kaj v uredbi v resnici piše"},
                {"t": "p", "text":
                    "Nič skrivnega. Samo mehanizem, napisan v jeziku, ki ga razumejo samo homologacijske hiše. Preberimo ga po vrsti:"},
                {"t": "ul", "items": [
                    "Avto ima sistem **OBM**, ki stalno spremlja naprave za nadzor izpustov. Če zazna okvaro ali poseg, se stanje nadzora postavi na »Error«.",
                    "Od tistega trenutka teče števec **»OBM warning distance«**, ki se povečuje za 0,1 km na vsakih 0,1 km vožnje z delujočim motorjem.",
                    "Ko števec preseže **2 400 km** (približno 1 491 milj), se pri naslednji vožnji aktivira **prisilna metoda** — najprej opozorila, nato omejitve.",
                    "Proizvajalec izbere **eno od štirih** možnosti: **A** — največ 20 vžigov motorja, nato ne več; **B** — še ena polna posoda goriva oziroma povprečni doseg rezervoarja, nato ne več; **C** — po naslednjem tankanju avto ne vžge; **D** — blokada tankanja, torej bencinska pipa se ne odpre.",
                    "Po popravilu lahko **preprosto diagnostično orodje** (ne le pooblaščeni servis) prisilo deaktivira, da se avto lahko vžge; sledi največ **400 km** (približno 249 milj) vožnje za preveritev popravila.",
                    "Če se napaka vrne, se števec postavi na **2 401 km**, prisila se aktivira takoj, in takrat so dovoljeni le še **3 vžigi**.",
                    "Izjeme: reševalne službe, vojska, civilna zaščita, gasilci in policija; trajno jih sme deaktivirati le proizvajalec. Pri hibridih lahko **vožnja brez motorja z notranjim zgorevanjem ostane neomejena**.",
                ]},
                {"t": "h2", "text": "Zakaj me to moti kot državljana"},
                {"t": "p", "text":
                    "Ne moti me, da Evropa preganja goljufanje pri izpustih. Moti me, kako si je to zamislila in kako mi to sporoča."},
                {"t": "ul", "items": [
                    "**Domneva krivde je vgrajena v senzor.** Uredba ne razlikuje med goljufom, ki je odstranil filter, in človekom, "
                    "ki ima pokvarjen senzor. Oba sta najprej »Error«, oba dobita isto uro. Dokler se ne izkaže nasprotno, sem za sistem "
                    "okvara, ne lastnik.",
                    "**Aritmetika je nevidna.** 2 400 km in 400 km in trije vžigi so zapisani v aneksu, ki ga nisem nikoli prejel. "
                    "V mojem avtomobilu te številke obstajajo, v mojem jeziku pa ne. Izvedel bom, kaj pomenijo, ko bo avto stal in "
                    "ne bo hotel vžgati — to je najslabši možen način obveščanja.",
                    "**Okno za popravilo je prekratko za resnično življenje.** 400 km in nato trije vžigi: to je dovolj, če imaš "
                    "servis za vogalom. Ni dovolj za nekoga na podeželju, za družino na poti, za avto, ki crkne v nedeljo zvečer na "
                    "avtocesti med dvema državama.",
                    "**Napaka se podeduje.** Rabljeni avto lahko kupim s števcem, ki je že globoko v ciklu. Zgodovina opozoril ni "
                    "del dokumentacije, ki bi mi jo moral prodajalec izročiti v berljivi obliki. Plačam za tujo malomarnost.",
                    "**Koda, ki odloča, ni moja in ni javna.** Kaj je »poseg« in kaj »okvara«, določa programska oprema proizvajalca. "
                    "Homologacijska dokumentacija ni odprta; ne morem preveriti, ali sistem pravilno razlikuje med napako in goljufijo. "
                    "Verjeti moram — to pa ni pravni standard, to je veroizpoved.",
                    "**Evropa napiše arhitekturo, industriji pusti meni.** Uredba ne izbere ene rešitve; ponudi štiri in prepusti "
                    "proizvajalcu, naj izbere. Državljan tako ne ve niti tega, kdo se je odločil za blokado tankanja — Bruselj ali "
                    "blagovna znamka, ki jo vozim. Odgovornost je razpršena do nevidnosti.",
                ]},
                {"t": "p", "text":
                    "In še birokratska ironija, ki me najbolj moti: enaka logika — opozori, omeji, ne dovoli vžiga — že desetletje "
                    "velja za posodo z AdBlue. Namesto da bi jo poenostavili in razložili, jo je Evropa razširila z ene posode na "
                    "*vsako* nadzorovano napako in *vsak* sum posega. Pravilo je postalo širše, razlaga pa ni nastala nobena."},
                {"t": "h2", "text": "Kar je v uredbi dobro"},
                {"t": "p", "text":
                    "Pošteno je treba povedati tudi to, ker bi sicer moja jeza bila le jeza. V uredbi so tri stvari, ki so v redu:"},
                {"t": "ul", "items": [
                    "**Prisilo lahko prekliče preprosto diagnostično orodje**, ne le pooblaščeni servis. To je zavestna odločitev v "
                    "korist neodvisnih serviserjev in v korist lastnika, ki ni ujet v eno blagovno znamko.",
                    "**Proizvajalec mora kupca obvestiti** o delovanju opozoril in prisile — v priročniku ali drugače. Slabo, ker "
                    "ostaja pri priročniku, a obveznost obstaja in jo je mogoče iztožiti.",
                    "**Izjeme za reševalce, gasilce, policijo in vojsko** ter pravilo, da trajno deaktivacijo opravi le proizvajalec. "
                    "Nekdo je pomislil na vozila, ki ne smejo odpovedati.",
                ]},
                {"t": "h2", "text": "Kaj bi kot državljan zahteval"},
                {"t": "ol", "items": [
                    "**En list razlage v mojem jeziku**, priložen vsakemu novemu vozilu in vsaki homologaciji: kaj se zgodi, kdaj, s "
                    "kakšnimi številkami in kaj storim. Ne aneks; en list.",
                    "**Berljivo zgodovino opozoril** pri prodaji rabljenega vozila, dostopno prek standardnega diagnostičnega vmesnika, "
                    "ne le v servisni bazi znamke.",
                    "**Varno pristanišče za okvaro brez krivde.** Če pooblaščeni pregled potrdi, da je šlo za okvaro sestavnega dela in "
                    "ne za poseg, se števec ponastavi brez treh vžigov in brez stroškov dokazovanja na meni.",
                    "**Brez blokade tankanja na osebnih vozilih.** Možnost D naj ostane za komercialna vozila ali naj se črta; bencinska "
                    "pipa je poseg v lastnino, ki ni sorazmeren z napako senzorja.",
                    "**Pritožbo, ki ni pri proizvajalcu.** Preden avto utihne, mora obstajati pot do neodvisnega organa — ne le do "
                    "servisa, ki je plačan od tistega, ki je napako zapisal.",
                    "**Odprto homologacijsko dokumentacijo** za logiko OBM in prisile, vsaj v delu, ki se tiče tega, kdaj vozilo neha "
                    "vžigati. Plačal sem ga jaz; smem vedeti, kako deluje.",
                ]},
                {"t": "h2", "text": "Kje je izvirnik"},
                {"t": "p", "text":
                    "Ne verjemite ne meni ne posnetku. Izvirnik je javen in ga je mogoče prebrati: Uredba Komisije (EU) 2025/1707 v "
                    f"[Uradnem listu EU]({L['oj_eli']}), v [bazi EUR-Lex po oznaki CELEX]({L['oj_celex']}) in v "
                    f"[strojno berljivi različici Urada za publikacije]({L['oj_cellar']}). Uporabo ureja matična uredba "
                    f"[Evro 7 (EU) 2024/1257]({L['euro7']}), ki se za nova tipska odobritva osebnih vozil in lahkih dostavnih vozil "
                    "uporablja od 29. novembra 2026, za vsa nova vozila pa od 29. novembra 2027. Vaš avto iz leta 2019 ta uredba ne zanima."},
                {"t": "p", "text":
                    "Preveril sem vsako obarvano poved v posnetku, eno po eno, proti izvirniku. Vse so dobesedne. To je hkrati dobra "
                    "in slaba novica: dobra, ker sistem deluje in dokument ni ponarejen; slaba, ker je dokument, ki odloča o tem, ali "
                    "bom jutri prišel na delo, objavljen na način, ki ga razumejo samo tisti, ki so ga napisali. Dokler bo tako, bodo "
                    "namesto razlage krožili posnetki z roza ozadjem — in ljudje jim bomo verjeli, ker nimamo česa drugega."},
            ],
            "take": [
                {"t": "h2", "text": "Kaj od tega ostane"},
                {"t": "ol", "items": [
                    "**Dokument ni lažen; komunikacija je.** Uredba je resnična, posnetek je točen, razlage ni. To ni problem resnice, ampak problem dostopa.",
                    "**Pravilo je tehnično obrambno, politično pa slepo.** Kaznuje napako enako kot goljufijo, dokler se ne izkaže drugače.",
                    "**Sorazmernost je vprašanje številk.** 2 400 km opozarjanja je pošteno; 400 km in trije vžigi za preveritev popravila niso.",
                    "**Odgovornost mora imeti ime.** Če je blokada tankanja dovoljena, mora biti jasno, kdo jo je izbral — in državljan mora imeti pot do pritožbe, ki ni pri prodajalcu.",
                    "**Evropa se ne brani s pojasnilom, ampak z berljivostjo.** En list v mojem jeziku bi naredil več za zaupanje kot deset aneksov, ki jih nihče ne prebere.",
                ]},
            ],
            "method": [
                {"t": "h2", "text": "Opomba o metodi"},
                {"t": "ul", "items": [
                    "Izvirnik sem prebral v celoti in vsako obarvano poved v posnetku primerjal z njim; vse so dobesedne, vključno s številkami (2 400 km, 20 vžigov, 400 km, 3 vžigi).",
                    "Uredba 2025/1707 sama ne določa začetka uporabe; ta izhaja iz matične uredbe Evro 7 (EU) 2024/1257 — nova tipska odobritva od 29. novembra 2026, vsa nova vozila od 29. novembra 2027.",
                    "Posnetek je objavljen z dovoljenjem za ponovno uporabo dokumentov EU; vir je naveden pod sliko. Obarve na posnetku niso moje — dodal jih je tisti, ki mi ga je poslal, in prav zato sem šel preverjat.",
                ]},
            ],
            "sources": [
                {"t": "h2", "text": "Viri"},
                {"t": "sources", "items": [
                    {"label": "Uredba Komisije (EU) 2025/1707 z dne 25. 7. 2025 (Uradni list EU, 5. 9. 2025) — ELI", "url": L["oj_eli"]},
                    {"label": "EUR-Lex: CELEX 32025R1707", "url": L["oj_celex"]},
                    {"label": "Urad za publikacije EU: strojno berljiva različica akta (Cellar)", "url": L["oj_cellar"]},
                    {"label": "Uredba (EU) 2024/1257 (Evro 7) — matična uredba in datumi uporabe", "url": L["euro7"]},
                ]},
            ],
            "next": [],
            "download": [{"t": "download", "label": "Prenesi esej kot PDF", "href": "downloads/uredba-2025-1707-sl.pdf"}],
        }

    return {
        "intro": [
            {"t": "note", "title": "What this is", "text":
                "This is a commentary, not a report. Every number and every quotation in it has been checked against the text of "
                "Regulation 2025/1707 in the Official Journal; the opinion about them is mine. The links to the original are at "
                "the end."},
            {"t": "h2", "text": "How I got here"},
            {"t": "p", "text":
                "A screenshot reached me: two pages of the Official Journal of the European Union, marked up in yellow and pink. On the "
                "left, a vehicle must carry an \u201cinducement method\u201d to ensure that faults in the emissions system get repaired; on "
                "the right, the manufacturer picks one of four options, all of which end with the car not starting."},
            {"t": "p", "text":
                "My first reaction was that it was forged. Such things circulate; somebody paints three sentences and adds a headline. "
                "So I went looking for the original \u2014 and the original is real. Commission Implementing Regulation (EU) 2025/1707 of "
                "25 July 2025, published in the Official Journal on 5 September 2025, contains exactly those sentences, with the same "
                "numbers. No letter was added and none removed."},
            {"t": "p", "text":
                "And that is what bothers me. Not that Europe makes rules \u2014 that is its job. What bothers me is that I had to suspect a "
                "forgery in order to find out what applies to my own car, and that I had to go into the Official Journal to discover "
                "that this is not a conspiracy but an annex to a regulation nobody read."},
            {"t": "figure", "src": "assets/pen-paper/obm-2025-1707.jpg",
             "alt": "Two pages of the EU Official Journal containing Regulation 2025/1707, marked up in yellow and pink",
             "caption": "The screenshot I received: the Official Journal pages of Regulation 2025/1707 of 5 September 2025. The colour marks are not mine \u2014 the sender added them. Click for full size. Source: Official Journal of the EU, \u00a9 European Union, 2025; reuse of EU documents is permitted with attribution."},
        ],
        "body": [
            {"t": "h2", "text": "What the regulation actually says"},
            {"t": "p", "text":
                "Nothing secret. Just a mechanism, written in a language only type-approval houses read. Let us take it in order:"},
            {"t": "ul", "items": [
                "The car has an **OBM** system that monitors the emissions hardware continuously. If it detects a fault or an interference, the monitoring status is set to \u201cError\u201d.",
                "From that moment an **\u201cOBM warning distance\u201d counter** runs, increasing by 0.1 km for every 0.1 km driven with the engine running.",
                "When the counter passes **2 400 km** (about 1 491 miles), an **inducement method** activates at the start of the next trip \u2014 first warnings, then restrictions.",
                "The manufacturer chooses **one of four** options: **A** \u2014 at most 20 engine starts, then none; **B** \u2014 one more full tank, i.e. the average range of a tank, then none; **C** \u2014 after the next refuelling the car will not start; **D** \u2014 fuel lockout, the filler simply will not open.",
                "After a repair, a **generic scan tool** \u2014 not only a franchised dealer \u2014 may deactivate the inducement so the car starts; you then get at most **400 km** (about 249 miles) of driving to validate the fix.",
                "If the fault returns, the counter is set to **2 401 km**, the inducement reactivates at once, and only **3 engine starts** are permitted.",
                "Exemptions: rescue services, armed forces, civil defence, fire services and police, and only the manufacturer may permanently deactivate it. On hybrids, **zero-emission driving may stay unrestricted**.",
            ]},
            {"t": "h2", "text": "Why this bothers me as a citizen"},
            {"t": "p", "text":
                "It is not that Europe pursues emissions cheating. It is how it has designed this, and how it tells me about it."},
            {"t": "ul", "items": [
                "**The presumption of guilt sits in the sensor.** The regulation does not distinguish between a fraudster who removed a "
                "filter and a man with a failed sensor. Both are \u201cError\u201d first, both get the same clock. Until proven otherwise, I am, "
                "to the system, a fault rather than an owner.",
                "**The arithmetic is invisible.** 2,400 km, 400 km and three starts are written in an annex I was never handed. Those "
                "figures exist inside my car but not in my language. I will learn what they mean when the car is standing still and "
                "refusing to start \u2014 the worst possible way to inform anybody.",
                "**The repair window is too short for real life.** 400 km and then three starts: enough if the workshop is around the "
                "corner. Not enough for someone in the countryside, for a family on a journey, for a car that fails on a Sunday night "
                "on a motorway between two countries.",
                "**The fault is inherited.** I can buy a used car already deep into the cycle. The warning history is not part of the "
                "documentation a seller must hand me in readable form. I pay for someone else's neglect.",
                "**The deciding code is neither mine nor public.** What counts as \u201cinterference\u201d and what as \u201cfault\u201d is set by the "
                "manufacturer's software. Type-approval documentation is not open; I cannot check whether the system distinguishes "
                "error from fraud. I have to believe \u2014 and belief is not a legal standard.",
                "**Europe writes the architecture and leaves the menu to industry.** The regulation does not pick one solution; it "
                "offers four and lets the manufacturer choose. The citizen therefore does not even know who opted for fuel lockout \u2014 "
                "Brussels or the badge I drive. Responsibility is spread until it disappears.",
            ]},
            {"t": "p", "text":
                "And the bureaucratic irony that irritates me most: the same logic \u2014 warn, restrict, refuse to start \u2014 has applied for "
                "a decade to the AdBlue tank. Instead of simplifying and explaining it, Europe widened it from one tank to *every* "
                "monitored fault and *every* suspected interference. The rule became broader and no explanation was produced."},
            {"t": "h2", "text": "What is good in it"},
            {"t": "p", "text":
                "Fairness requires this too, or my anger would be just anger. Three things in the regulation are right:"},
            {"t": "ul", "items": [
                "**A generic diagnostic tool can lift the inducement**, not only a franchised dealer. That is a deliberate choice in "
                "favour of independent workshops and of an owner who is not trapped inside one brand.",
                "**The manufacturer must inform the buyer** about how the warnings and the inducement work \u2014 in the manual or "
                "otherwise. Weak, because it stops at the manual, but the obligation exists and can be enforced.",
                "**Exemptions for rescue, fire, police and the armed forces**, and the rule that only the manufacturer may deactivate "
                "the system permanently. Somebody thought about vehicles that must not fail.",
            ]},
            {"t": "h2", "text": "What I would demand"},
            {"t": "ol", "items": [
                "**One sheet of explanation in my language**, attached to every new vehicle and every type-approval: what happens, "
                "when, with which numbers, and what I am supposed to do. Not an annex; one sheet.",
                "**A readable warning history** when a used car is sold, available through the standard diagnostic port, not only in "
                "the brand's service database.",
                "**A safe harbour for a fault without fault.** If an authorised inspection confirms a component failed rather than "
                "someone interfered, the counter resets without the three-start limit and without the burden of proof landing on me.",
                "**No fuel lockout on passenger cars.** Option D should stay for commercial fleets or be deleted; a sealed filler is "
                "an interference with property that no sensor fault justifies.",
                "**An appeal that is not at the manufacturer.** Before the car goes silent there must be a route to an independent "
                "body \u2014 not only to a workshop paid by the party that recorded the fault.",
                "**Open type-approval documentation** for the OBM and inducement logic, at least the part that decides when a vehicle "
                "stops starting. I paid for it; I may know how it works.",
            ]},
            {"t": "h2", "text": "Where the original is"},
            {"t": "p", "text":
                "Do not believe me and do not believe the screenshot. The original is public and readable: Commission Implementing "
                f"Regulation (EU) 2025/1707 in the [Official Journal]({L['oj_eli']}), in [EUR-Lex by CELEX number]({L['oj_celex']}) and "
                f"as a [machine-readable copy from the Publications Office]({L['oj_cellar']}). Its use is governed by the parent "
                f"[Euro 7 regulation (EU) 2024/1257]({L['euro7']}), which applies to new type-approvals of cars and light vans from "
                "29 November 2026 and to all new such vehicles from 29 November 2027. Your 2019 car is not affected by this regulation."},
            {"t": "p", "text":
                "I checked every highlighted sentence in the screenshot, one by one, against the original. All are verbatim. That is "
                "both good and bad news: good, because the system works and the document is not forged; bad, because a document that "
                "decides whether I get to work tomorrow is published in a form only its authors can read. Until that changes, "
                "screenshots with pink backgrounds will circulate instead of explanations \u2014 and we will believe them, because we have "
                "nothing else."},
        ],
        "take": [
            {"t": "h2", "text": "What stays with me"},
            {"t": "ol", "items": [
                "**The document is not fake; the communication is.** The regulation is real, the screenshot is accurate, the explanation does not exist. That is a problem of access, not of truth.",
                "**The rule is defensible technically and blind politically.** It punishes a failure exactly like a fraud until the opposite is proven.",
                "**Proportionality is a question of numbers.** 2,400 km of warning is fair; 400 km and three starts to validate a repair are not.",
                "**Responsibility must have a name.** If fuel lockout is permitted, it must be clear who chose it \u2014 and the citizen needs a route of appeal that is not the seller.",
                "**Europe defends itself with readability, not with explanation.** One sheet in my own language would do more for trust than ten annexes nobody reads.",
            ]},
        ],
        "method": [
            {"t": "h2", "text": "A note on method"},
            {"t": "ul", "items": [
                "I read the original in full and compared every highlighted sentence in the screenshot with it; all are verbatim, numbers included (2 400 km, 20 starts, 400 km, 3 starts).",
                "Regulation 2025/1707 does not itself set its start date; that comes from the parent Euro 7 regulation (EU) 2024/1257 \u2014 new type-approvals from 29 November 2026, all new vehicles from 29 November 2027.",
                "The screenshot is reproduced under the EU's reuse policy for official documents; the credit is under the image. The colour marks are not mine \u2014 they were added by whoever sent it to me, which is precisely why I went to check.",
            ]},
        ],
        "sources": [
            {"t": "h2", "text": "Sources"},
            {"t": "sources", "items": [
                {"label": "Commission Implementing Regulation (EU) 2025/1707 of 25 July 2025 (OJ, 5 Sep 2025) \u2014 ELI", "url": L["oj_eli"]},
                {"label": "EUR-Lex: CELEX 32025R1707", "url": L["oj_celex"]},
                {"label": "Publications Office: machine-readable copy of the act (Cellar)", "url": L["oj_cellar"]},
                {"label": "Regulation (EU) 2024/1257 (Euro 7) \u2014 the parent act and its application dates", "url": L["euro7"]},
            ]},
        ],
        "next": [],
        "download": [{"t": "download", "label": "Download the essay as a PDF", "href": "downloads/regulation-2025-1707-en.pdf"}],
    }


def fuel_sections(lang):
    """The recipe: what the price is made of, when the inputs exist, where they are published, and the
    arithmetic that turns them into the number on the pump. Every figure in the worked example is one
    that reproduces a published maximum — the petrol one to the cent."""
    if lang == "sl":
        return {
            "intro": [
                {"t": "note", "title": "Kaj je to", "text":
                    "To ni napoved in ne komentar. To je recept: kateri podatki vstopijo v ceno, kdaj so na voljo, "
                    "kje so objavljeni in kako iz njih nastane številka na črpalki. Postopek je preverjen na uradno "
                    "objavljenih cenah za teden od 8. decembra 2026 — bencin se iz njih izračuna do centa natančno, "
                    "dizel in kurilno olje na cent. Viri so na koncu."},
                {"t": "h2", "text": "Cena je predpis, ne ponudba"},
                {"t": "p", "text":
                    "Na bencinskem servisu zunaj avtoceste cene ne določi trgovec. Vlada z uredbo predpiše najvišjo "
                    "dovoljeno drobnoprodajno ceno za **95-oktanski neosvinčeni bencin (NMB-95)**, **dizelsko gorivo** in "
                    "**ekstra lahko kurilno olje (KOEL)**, trgovec pa lahko prodaja po njej ali ceneje. Vse ostalo — 98- in "
                    "100-oktanski bencin, premium dizel, avtoplin — je tržno in v tem izračunu ne nastopa."},
                {"t": "p", "text":
                    "Zato se cena ob torkih ne »odpre« kot delnica: izračuna se vnaprej, po formuli, iz podatkov, ki so "
                    "takrat že vsi na mizi. Kdor ima iste vhodne podatke, dobi isto številko. To je celotna skrivnost."},
            ],
            "body": [
                {"t": "h2", "text": "Iz česa je sestavljen en liter"},
                {"t": "p", "text":
                    "Ministrstvo za infrastrukturo in energetiko na svoji strani našteje sestavine drobnoprodajne cene: "
                    "prodajna cena brez dajatev, okoljska dajatev za CO₂, prispevek za energetsko učinkovitost (URE), "
                    "prispevek OVE+SPTE, trošarina in DDV, ki se obračuna na vse prejšnje postavke. Temu se pridružita "
                    "še nadomestilo za obvezne zaloge nafte in marža, ki jo uredba omeji."},
                {"t": "ul", "items": [
                    "**Prodajna cena brez dajatev** — borzna cena goriva, dostavljenega v sredozemska pristanišča "
                    "(CIF Med), preračunana v evre na liter. Ta del se vsak teden spremeni in je edini, ki ga trg resnično premika.",
                    "**Trošarina** — od 16. junija 2026: 0,41759 €/l za neosvinčeni bencin in 0,33000 €/l za dizel; "
                    "od 22. septembra 2026 še 0,02100 €/l za kurilno olje.",
                    "**Okoljska dajatev za CO₂** — od 10. septembra 2024 vrednotena po 30,85 € na tono emisij. Za goriva je "
                    "bila začasno ukinjena in se **15. decembra 2026 vrača** v polni višini.",
                    "**Prispevek URE** — začasno ukinjen do 14. decembra 2026, enako kot dajatev CO₂.",
                    "**Prispevek OVE+SPTE** — 0,91 c/l, določa ga vlada.",
                    "**Nadomestilo za obvezne zaloge nafte** — 1,22 c/l; iz njega se plačujejo državne zaloge za najmanj 90 dni.",
                    "**Marža trgovca** — uredba jo omeji: od 16. junija 2026 največ 0,115 €/l pri vseh treh gorivih.",
                    "**DDV 22 %** — obračuna se na vsoto vsega naštetega, ne le na gorivo.",
                ]},
                {"t": "h2", "text": "Kdaj in kje pogledaš podatke"},
                {"t": "p", "text":
                    "Vrstni red je vedno isti, in če ga poznaš, te nobena številka ne preseneti. Teden razdelimo na dva dela: "
                    "prvi je teden, v katerem se nabirajo kotacije, drugi je teden, v katerem velja cena, ki iz njih sledi."},
                {"t": "ol", "items": [
                    "**Ponedeljek–petek prejšnjega tedna: kotacije.** V formulo vstopi pet borznih kotacij, ena na delovni dan, "
                    "iz PLATT'S European Marketscan (CIF Med). Iz njih nastane sedemdnevno povprečje. Kotacije so plačljive, "
                    "zato jih posameznik redko vidi v izvirniku; javni modeli (med njimi napovedgoriv.si) objavljajo svoje "
                    "povprečje, ki se od uradnega lahko razlikuje za desetinko centa.",
                    "**Isti dnevi: tečaj.** Tečaj dolarja se upošteva kot povprečje obdobja; dnevne referenčne tečaje ECB "
                    "objavi vsak delovni dan okoli 16. ure po srednjeevropskem času.",
                    "**Ponedeljek popoldne: objava.** Ministrstvo objavi nove najvišje dovoljene cene na "
                    "[gov.si, stran o cenah naftnih derivatov](https://www.gov.si/teme/cene-naftnih-derivatov/): v prvi tabeli "
                    "sta NMB-95 in dizel, v drugi kurilno olje. Vsaka vrstica je obdobje veljavnosti (»od 8. 12. do 14. 12. 2026«) "
                    "in cena ob njej.",
                    "**Torek do ponedeljka: veljavnost.** Nova cena velja od torka do vključno naslednjega ponedeljka. "
                    "Na avtocestah in hitrih cestah cene niso regulirane.",
                    "**Kadarkoli: dajatve.** Višino trošarin in marže ministrstvo navaja na isti strani, sklep o okoljski dajatvi "
                    "za CO₂ pa je objavljen posebej — z datumom začetka in konca veljavnosti vsake spremembe.",
                ]},
                {"t": "h2", "text": "Recept v šestih korakih"},
                {"t": "p", "text":
                    "Za en liter velja ta račun. Velike črke so zneski v evrih na liter, razen povprečja, ki je v dolarjih na tono:"},
                {"t": "ol", "items": [
                    "**Povpreči pet kotacij** za izbrano gorivo: P (USD/t).",
                    "**Preračunaj v evre na liter:** P × gostota ÷ 1000 ÷ tečaj USD/EUR. Gostota je 0,755 kg/l za bencin in "
                    "0,845 kg/l za dizel in kurilno olje; deljenje s 1000 spremeni kilograme v tone.",
                    "**Prištej trošarino** (T).",
                    "**Prištej okoljski dajatvi in prispevka:** CO₂, URE, OVE+SPTE.",
                    "**Prištej nadomestilo za obvezne zaloge in maržo** (največ 0,115 €/l).",
                    "**Pomnoži z 1,22** (DDV) in zaokroži na tri decimalke. Dobljeno število je najvišja dovoljena cena.",
                ]},
                {"t": "p", "text":
                    "Zapisano v eni vrstici: **C = (P × ρ ÷ 1000 ÷ FX + T + CO₂ + URE + OVE + REZ + M) × 1,22**."},
                {"t": "h2", "text": "Izračun za teden od 8. decembra 2026"},
                {"t": "p", "text":
                    "Kotacije od ponedeljka 30. novembra do petka 4. decembra 2026 so bile v povprečju 886,15 USD/t za bencin "
                    "in 1.157,00 USD/t za dizel; povprečni tečaj 1,0857 USD za evro. Tedaj je za bencin račun tak:"},
                {"t": "ul", "items": [
                    "borza: 886,15 × 0,755 ÷ 1000 ÷ 1,0857 = **0,6163 €/l**",
                    "+ trošarina **0,41759** + CO₂ **0,00** (ukinjena) + URE **0,00** (ukinjen) + OVE+SPTE **0,00911** + obvezne zaloge **0,01222** + marža **0,11500** = **1,17017 €/l**",
                    "× 1,22 = **1,4276 → 1,428 €/l**, kar je natanko cena, ki jo je ministrstvo objavilo za obdobje od 8. do 14. decembra 2026.",
                ]},
                {"t": "p", "text":
                    "Pri dizlu je borzni del večji in trošarina nižja: 1.157,00 × 0,845 ÷ 1000 ÷ 1,0857 = 0,9004 €/l, s "
                    "primaknjenimi 0,33000 trošarine in enakimi dodatki 1,36674 €/l, kar z DDV znese 1,6674 → **1,667 €/l** "
                    "proti uradno objavljenih **1,668 €/l**. Pri kurilnem olju je trošarina le 0,02100 €/l, zato je rezultat "
                    "1,2904 → **1,290 €/l** proti objavljenih **1,291 €/l**."},
                {"t": "p", "text":
                    "Bencin se torej ujame do centa, dizel in kurilno olje zadeneta en cent prenizko. Razlika ni skrivnost: "
                    "javno povprečje kotacij ni isto kot plačljive kotacije, ki jih uporablja ministrstvo, in tudi tečaj se "
                    "povpreči nekoliko drugače. Za branje cene je to dovolj natančno; kdor hoče uradno številko, pogleda "
                    "tabelo, ne izračuna."},
                {"t": "figure", "src": "assets/pen-paper/gorivo-sl.png",
                 "alt": "Sestava cene litra bencina in dizla za teden od 8. decembra 2026",
                 "caption": "Iz česa je sestavljen liter: borzna cena, trošarina, prispevka, obvezne zaloge, marža in DDV. "
                            "Zneski so iz izračuna zgoraj in se seštejejo v objavljeno ceno. Klikni za polno velikost."},
                {"t": "h2", "text": "Kaj lahko premakne ceno brez borze"},
                {"t": "p", "text":
                    "Borza je le en del. Drugi del je politika, in ta se premika z odloki — zato so v tabeli datum veljavnosti "
                    "in ne le cene:"},
                {"t": "ul", "items": [
                    "**Vračanje dajatve CO₂, 15. december 2026.** Po sklepu vlade se polna obremenitev 30,85 € na tono emisij "
                    "vrača; takrat znaša dajatev 0,07096 €/l za bencin ter 0,08330 €/l za dizel in kurilno olje. To je edini "
                    "znani dogodek, ki bo ceno dvignil bolj kot borza.",
                    "**Trošarine.** Vlada jih prilagaja z uredbo; od 16. junija 2026 veljajo navedene vrednosti, Svet EU pa je "
                    "9. novembra 2026 odobril znižanje trošarine na bencin do 13,95 c/l za šest mesecev, kar je meja, pod katero "
                    "vlada ne more iti.",
                    "**Marža.** Do 16. junija 2026 je bila najvišja dovoljena marža 0,0994 €/l, zdaj 0,115 €/l; vsaka sprememba "
                    "se pozna v celoti, ker se obračuna tudi DDV na maržo.",
                    "**Dodatek za biokomponente** je bil iz formule črtan 22. septembra 2026 — redek primer, ko se cena zniža "
                    "brez padca borze.",
                ]},
                {"t": "h2", "text": "Zakaj je na avtocesti drugače"},
                {"t": "p", "text":
                    "Regulirana cena velja za servise zunaj avtocest in hitrih cest. Na avtocestah trgovec oblikuje ceno sam, "
                    "zato so razlike med črpalkami tam normalne in jih ta izračun ne pojasni. Če primerjaš dve ceni, najprej "
                    "preveri, ali sta z iste strani te meje."},
            ],
            "take": [
                {"t": "h2", "text": "Če si zapomniš samo troje"},
                {"t": "ul", "items": [
                    "**Cena se izračuna iz prejšnjega tedna, objavi v ponedeljek popoldne in velja od torka do ponedeljka.** "
                    "Kdor ve to, ve tudi, kdaj gledati in kdaj ne.",
                    "**Borzni del je edini tržni del; vse drugo so dajatve in omejena marža.** Zato lahko cena zraste tudi, ko "
                    "nafta pade — in obratno.",
                    "**Vsak lahko preveri izračun na papirju** do centa pri bencinu in na cent pri dizlu. Če se ne ujame, "
                    "običajno manjka sprememba dajatve ali marže, ne pa napaka v formuli.",
                ]},
            ],
            "method": [
                {"t": "h2", "text": "Opomba o metodi"},
                {"t": "ul", "items": [
                    "Sestavine cene in višine dajatev so prepisane s strani ministrstva o cenah naftnih derivatov; cene in obdobja "
                    "veljavnosti iz obeh tabel na isti strani.",
                    "Povprečja kotacij in tečaj so javno objavljena povprečja javnega modela napovedgoriv.si; uradna povprečja "
                    "temeljijo na plačljivih kotacijah PLATT'S European Marketscan in niso javna.",
                    "Izračun je narejen s tema dvema povprečjema in z gostotama 0,755 kg/l (bencin) ter 0,845 kg/l (dizel in "
                    "kurilno olje). Bencin se ujame na cent, dizel in kurilno olje zadeneta en cent prenizko.",
                    "Nadomestilo za obvezne zaloge nafte (1,22 c/l) je v izračunu ločena postavka; brez nje se objavljena cena "
                    "ne reproducira, z njo pa se. Ministrstvo ga v seznamu sestavin ne navaja po imenu.",
                    "Vse številke so zaokrožene šele na koncu, pri ceni; vmesni zneski so zapisani na štiri decimalke, da se "
                    "vidijo centi.",
                ]},
            ],
            "sources": [
                {"t": "h2", "text": "Viri"},
                {"t": "sources", "items": [
                    {"label": "gov.si: Cene naftnih derivatov — sestava cene, trošarine in marže, tabeli najvišjih dovoljenih cen",
                     "url": "https://www.gov.si/teme/cene-naftnih-derivatov/"},
                    {"label": "gov.si: Vlada znižala trošarino na bencin (15. 6. 2026)",
                     "url": "https://www.gov.si/novice/2026-06-15-vlada-znizala-trosarino-na-bencin/"},
                    {"label": "Uredba o oblikovanju cen določenih naftnih derivatov (PISRS, URED7386)",
                     "url": "https://pisrs.si/pregledPredpisa?id=URED7386"},
                    {"label": "ECB: referenčni tečaj evra za dolar (dnevna objava)",
                     "url": "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html"},
                    {"label": "napovedgoriv.si: javni model — tedenska povprečja kotacij, tečaj, prikaz dajatev",
                     "url": "https://napovedgoriv.si/"},
                    {"label": "EUR-Lex: postopek 2026/317 — odobritev znižanja trošarine na bencin do 13,95 c/l",
                     "url": "https://eur-lex.europa.eu/procedure/EN/2026_317"},
                ]},
            ],
            "next": [],
            "download": [{"t": "download", "label": "Prenesi članek kot PDF", "href": "downloads/gorivo-2026-sl.pdf"}],
        }

    return {
        "intro": [
            {"t": "note", "title": "What this is", "text":
                "This is neither a forecast nor a commentary. It is a recipe: which data enter the price, when they exist, "
                "where they are published, and how they turn into the number on the pump. The procedure is checked against the "
                "officially published prices for the week from 8 December 2026 — petrol reproduces to the cent, diesel and "
                "heating oil to within a cent. Sources at the end."},
            {"t": "h2", "text": "The price is a regulation, not an offer"},
            {"t": "p", "text":
                "At a filling station outside the motorway network the dealer does not set the price. By decree the government "
                "sets a **maximum retail price** for **95-octane unleaded petrol (NMB-95)**, **diesel** and **extra light "
                "heating oil (KOEL)**; the dealer may sell at it or below it. Everything else — 98 and 100-octane petrol, "
                "premium diesel, LPG — is market priced and does not appear in this calculation."},
            {"t": "p", "text":
                "That is why the price does not \"open\" on Tuesdays like a share: it is computed in advance, from data that is "
                "already complete by then. Anyone with the same inputs gets the same number. That is the whole secret."},
        ],
        "body": [
            {"t": "h2", "text": "What one litre is made of"},
            {"t": "p", "text":
                "The Ministry of Infrastructure and Energy lists the components of the retail price: the sale price without "
                "duties, the environmental levy for CO₂, the energy-efficiency contribution (URE), the RES+CHP contribution, "
                "excise, and VAT charged on all of the preceding. Two more items join them: the compulsory oil-stocks "
                "contribution and the dealer margin, which the decree caps."},
            {"t": "ul", "items": [
                "**Sale price without duties** — the exchange price of fuel delivered to Mediterranean ports (CIF Med), "
                "converted to euro per litre. This is the only part the market genuinely moves, and it changes weekly.",
                "**Excise** — since 16 June 2026: 0,41759 €/l for unleaded petrol and 0,33000 €/l for diesel; since "
                "22 September 2026 also 0,02100 €/l for heating oil.",
                "**CO₂ environmental levy** — valued at 30,85 € per tonne of emissions since 10 September 2024. It was "
                "temporarily suspended for fuels and **returns in full on 15 December 2026**.",
                "**URE contribution** — temporarily suspended until 14 December 2026, like the CO₂ levy.",
                "**RES+CHP contribution** — 0,91 c/l, set by the government.",
                "**Compulsory oil-stocks contribution** — 1,22 c/l; it pays for the state reserves of at least 90 days.",
                "**Dealer margin** — capped by decree: at most 0,115 €/l for all three fuels since 16 June 2026.",
                "**VAT at 22 %** — charged on the sum of everything above, not only on the fuel.",
            ]},
            {"t": "h2", "text": "When and where to look up the data"},
            {"t": "p", "text":
                "The order never changes, and once you know it no number surprises you. The week splits in two: the week in "
                "which the quotations accumulate, and the week in which the price that follows from them applies."},
            {"t": "ol", "items": [
                "**Monday to Friday of the previous week: the quotations.** Five exchange quotations enter the formula, one per "
                "working day, from PLATT'S European Marketscan (CIF Med). They produce a seven-day average. The quotations are "
                "paid, so an individual rarely sees the originals; public models (napovedgoriv.si among them) publish their own "
                "average, which can differ from the official one by a tenth of a cent.",
                "**The same days: the exchange rate.** The dollar rate is taken as an average over the period; the ECB publishes "
                "its daily reference rates every working day at about 16:00 CET.",
                "**Monday afternoon: publication.** The ministry publishes the new maximum prices on "
                "[gov.si, the fuel prices page](https://www.gov.si/teme/cene-naftnih-derivatov/): the first table carries NMB-95 "
                "and diesel, the second heating oil. Each row is a validity window (\"od 8. 12. do 14. 12. 2026\") with its "
                "price beside it.",
                "**Tuesday to Monday: validity.** The new price applies from Tuesday through the following Monday. On motorways "
                "and expressways prices are not regulated.",
                "**Any time: the duties.** Excise and margin values sit on the same ministry page, while the CO₂ decision is "
                "published separately — with the start and end date of every change.",
            ]},
            {"t": "h2", "text": "The recipe in six steps"},
            {"t": "p", "text":
                "For one litre the arithmetic is this. Capital letters are euro per litre, except the average, which is dollars "
                "per tonne:"},
            {"t": "ol", "items": [
                "**Average the five quotations** for the fuel: P (USD/t).",
                "**Convert to euro per litre:** P × density ÷ 1000 ÷ USD/EUR rate. Density is 0,755 kg/l for petrol and "
                "0,845 kg/l for diesel and heating oil; dividing by 1000 turns kilograms into tonnes.",
                "**Add the excise** (T).",
                "**Add the two environmental charges and the contribution:** CO₂, URE, RES+CHP.",
                "**Add the compulsory-stocks contribution and the margin** (at most 0,115 €/l).",
                "**Multiply by 1,22** (VAT) and round to three decimals. That is the maximum allowed price.",
            ]},
            {"t": "p", "text":
                "On one line: **C = (P × ρ ÷ 1000 ÷ FX + T + CO₂ + URE + OVE + RES + M) × 1,22**."},
            {"t": "h2", "text": "The calculation for the week from 8 December 2026"},
            {"t": "p", "text":
                "The quotations from Monday 30 November to Friday 4 December 2026 averaged 886,15 USD/t for petrol and "
                "1.157,00 USD/t for diesel; the average rate was 1,0857 USD per euro. For petrol the account then reads:"},
            {"t": "ul", "items": [
                "exchange: 886,15 × 0,755 ÷ 1000 ÷ 1,0857 = **0,6163 €/l**",
                "+ excise **0,41759** + CO₂ **0,00** (suspended) + URE **0,00** (suspended) + RES+CHP **0,00911** + "
                "compulsory stocks **0,01222** + margin **0,11500** = **1,17017 €/l**",
                "× 1,22 = **1,4276 → 1,428 €/l**, exactly the price the ministry published for 8–14 December 2026.",
            ]},
            {"t": "p", "text":
                "For diesel the exchange part is larger and the excise lower: 1.157,00 × 0,845 ÷ 1000 ÷ 1,0857 = 0,9004 €/l, "
                "plus 0,33000 of excise and the same additions gives 1,36674 €/l, which with VAT comes to 1,6674 → **1,667 €/l** "
                "against the published **1,668 €/l**. Heating oil carries only 0,02100 €/l of excise, so the result is "
                "1,2904 → **1,290 €/l** against the published **1,291 €/l**."},
            {"t": "p", "text":
                "Petrol therefore lands on the cent, diesel and heating oil one cent low. The difference is no mystery: the "
                "public average of quotations is not the paid quotation the ministry uses, and the rate is averaged slightly "
                "differently too. For reading a price that is precise enough; anyone who wants the official figure reads the "
                "table, not the calculation."},
            {"t": "figure", "src": "assets/pen-paper/gorivo-en.png",
             "alt": "The composition of a litre of petrol and diesel for the week from 8 December 2026",
             "caption": "What a litre is made of: exchange price, excise, two contributions, compulsory stocks, margin and "
                        "VAT. The amounts come from the calculation above and add up to the published price. Click for full size."},
            {"t": "h2", "text": "What can move the price without the exchange"},
            {"t": "p", "text":
                "The exchange is only one half. The other half is policy, and it moves by decree — which is why the table "
                "carries validity dates and not just prices:"},
            {"t": "ul", "items": [
                "**The CO₂ levy returns on 15 December 2026.** By government decision the full charge of 30,85 € per tonne of "
                "emissions comes back; from that day the levy is 0,07096 €/l for petrol and 0,08330 €/l for diesel and heating "
                "oil. This is the one known event that will lift the price more than the exchange will.",
                "**Excise.** The government adjusts it by decree; the values above have applied since 16 June 2026, and on "
                "9 November 2026 the EU Council approved cutting petrol excise by up to 13,95 c/l for six months — the floor "
                "the government cannot go below.",
                "**The margin.** Until 16 June 2026 the cap was 0,0994 €/l, now 0,115 €/l; any change lands in full, because VAT "
                "is charged on the margin as well.",
                "**The biocomponent addition** was removed from the formula on 22 September 2026 — one of the rare cases where "
                "the price falls without the exchange falling.",
            ]},
            {"t": "h2", "text": "Why the motorway is different"},
            {"t": "p", "text":
                "The regulated price covers stations outside motorways and expressways. On motorways the dealer sets the price, "
                "so differences between pumps there are normal and this calculation does not explain them. When comparing two "
                "prices, first check they are on the same side of that line."},
        ],
        "take": [
            {"t": "h2", "text": "If you remember only three things"},
            {"t": "ul", "items": [
                "**The price is computed from the previous week, published on Monday afternoon and valid from Tuesday to "
                "Monday.** Knowing that tells you when to look and when not to bother.",
                "**The exchange part is the only market part; everything else is duties and a capped margin.** That is why the "
                "price can rise while oil falls, and the other way round.",
                "**Anyone can check the arithmetic on paper** — to the cent for petrol, to within a cent for diesel. If it does "
                "not match, a duty or the margin usually changed, not the formula.",
            ]},
        ],
        "method": [
            {"t": "h2", "text": "A note on method"},
            {"t": "ul", "items": [
                "The components of the price and the duty amounts are copied from the ministry's fuel prices page; the prices "
                "and validity windows from the two tables on that same page.",
                "The quotation averages and the exchange rate are the publicly published averages of the public model "
                "napovedgoriv.si; the official averages rest on the paid PLATT'S European Marketscan quotations and are not public.",
                "The calculation uses those two averages and the densities 0,755 kg/l (petrol) and 0,845 kg/l (diesel and "
                "heating oil). Petrol reproduces the published price exactly; diesel and heating oil land one cent low.",
                "The compulsory oil-stocks contribution (1,22 c/l) is a separate line here; without it the published price "
                "cannot be reproduced, with it the petrol one can. The ministry does not name it in its list of components.",
                "Every number is rounded only at the end, in the price itself; the intermediate amounts are carried to four "
                "decimals so the cents stay visible.",
            ]},
        ],
        "sources": [
            {"t": "h2", "text": "Sources"},
            {"t": "sources", "items": [
                {"label": "gov.si: Fuel prices — price structure, excise and margins, both tables of maximum prices",
                 "url": "https://www.gov.si/teme/cene-naftnih-derivatov/"},
                {"label": "gov.si: the government cut petrol excise (15 June 2026)",
                 "url": "https://www.gov.si/novice/2026-06-15-vlada-znizala-trosarino-na-bencin/"},
                {"label": "Decree on the pricing of certain oil derivatives (PISRS, URED7386)",
                 "url": "https://pisrs.si/pregledPredpisa?id=URED7386"},
                {"label": "ECB: euro reference rate against the dollar (daily publication)",
                 "url": "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html"},
                {"label": "napovedgoriv.si: the public model — weekly quotation averages, exchange rate, duty display",
                 "url": "https://napovedgoriv.si/"},
                {"label": "EUR-Lex: procedure 2026/317 — approval of the petrol excise cut to 13,95 c/l",
                 "url": "https://eur-lex.europa.eu/procedure/EN/2026_317"},
            ]},
        ],
        "next": [],
        "download": [{"t": "download", "label": "Download the article as a PDF", "href": "downloads/gorivo-2026-en.pdf"}],
    }


ARTICLES = [
    {"id": "mediji-2026", "sections": media_sections,
     "title": {"sl": "Kdo ima slovenske medije — in kje stojijo",
               "en": "Who owns Slovenian media — and where they stand"},
     "standfirst": {
         "sl": "Dve karti, ki na enem mestu pokažeta, kdo je čigav medij in kam se posamezen medij uvršča. Prvi od dveh "
               "člankov: z lastniškimi verigami, z metodo in s povezavo do vsake trditve.",
         "en": "Two charts that put in one place who owns which outlet and where each outlet sits. The first of two pieces: "
               "with the ownership chains, the method, and a link behind every claim."},
     "pdf": {"sl": "downloads/mediji-in-lastnistvo-sl.pdf", "en": "downloads/media-ownership-en.pdf"},
     "figures": {"sl": "assets/pen-paper/mediji-os-sl.png", "en": "assets/pen-paper/media-axis-en.png"},
     "pair": True},
    {"id": "afere-2026", "sections": affairs_sections,
     "title": {"sl": "Odmevne korupcijske afere: kdo se pojavlja in kdo jih razkriva",
               "en": "The high-profile corruption affairs: who appears, and who breaks them"},
     "standfirst": {
         "sl": "Šestnajst imen, sedemindvajset imenovanj v dvajsetih letih in ena pravnomočna obsodba. Drugi od dveh člankov: "
               "kdo se v aferah pojavlja najpogosteje, s kakšnim izidom postopka in kateri medij jih je razkril.",
         "en": "Sixteen names, twenty-seven appearances across twenty years and one final conviction. The second of two pieces: "
               "who appears most often in the affairs, with what outcome, and which outlet broke them."},
     "pdf": {"sl": "downloads/korupcijske-afere-sl.pdf", "en": "downloads/corruption-affairs-en.pdf"},
     "figures": {"sl": "assets/pen-paper/korupcija-sl.png", "en": "assets/pen-paper/korupcija-en.png"},
     "pair": True},
    {"id": "uredba-2025-1707", "sections": essay_sections,
     "title": {"sl": "Uredba, ki mi v avto vgradi izvršitelja — in nihče mi je ne razloži",
               "en": "The regulation that installs an enforcer in my car — and nobody explains it"},
     "standfirst": {
         "sl": "Državljan Evrope sem, ki ga zanima, kaj se dogaja z njegovim avtomobilom. Ko sem dobil posnetek dveh strani "
               "Uradnega lista, sem najprej pomislil, da je ponarejen. Ni. In prav to je težava.",
         "en": "I am a European citizen who wants to know what is happening to his own car. When a screenshot of two pages of the "
               "Official Journal reached me, I assumed it was forged. It is not. That is exactly the problem."},
     "pdf": {"sl": "downloads/uredba-2025-1707-sl.pdf", "en": "downloads/regulation-2025-1707-en.pdf"},
     "figures": {"sl": "assets/pen-paper/obm-2025-1707.jpg", "en": "assets/pen-paper/obm-2025-1707.jpg"}},
    {"id": "gorivo-2026", "sections": fuel_sections,
     "title": {"sl": "Kako se izračuna cena bencina, dizla in kurilnega olja — recept v šestih korakih",
               "en": "How the price of petrol, diesel and heating oil is calculated — a recipe in six steps"},
     "standfirst": {
         "sl": "Cena na črpalki zunaj avtoceste ni ponudba, ampak izračun: pet borznih kotacij, en tečaj, tri trošarine, "
               "dva prispevka, omejena marža in 22 odstotkov DDV. Postopek, po katerem jo lahko preveri vsak — z izračunom "
               "za teden od 8. decembra 2026.",
         "en": "The price at a filling station outside the motorway is not an offer but a calculation: five exchange "
               "quotations, one exchange rate, three excises, two contributions, a capped margin and 22 percent VAT. The "
               "procedure anyone can check — with the worked example for the week from 8 December 2026."},
     "pdf": {"sl": "downloads/gorivo-2026-sl.pdf", "en": "downloads/gorivo-2026-en.pdf"},
     "figures": {"sl": "assets/pen-paper/gorivo-sl.png", "en": "assets/pen-paper/gorivo-en.png"},
     "dateISO": "2026-12-07",
     "date": {"sl": "7. december 2026", "en": "7 December 2026"}},
]

SHELF_NOTE = {
    "sl": "Dva članka o medijih, ki se dopolnjujeta — lastništvo pojasni, kdo lahko pritisne, afere pokažejo, kdo je pritisnil — "
          "esej o uredbi, ki mi v avto vgradi izvršitelja, in recept, po katerem se izračuna cena goriva. Vse v slovenščini in "
          "angleščini ter kot PDF.",
    "en": "Two pieces on the media that complete each other — ownership explains who could apply pressure, the affairs show who "
          "did — an essay on the regulation that installs an enforcer in my car, and the recipe by which the price of fuel is "
          "calculated. All in Slovene and English, and as PDFs.",
}


def compose(spec, lang):
    pool = spec["sections"](lang)
    blocks = []
    for part in ("intro", "body", "take", "method", "sources", "next", "download"):
        blocks += pool[part]
    return {
        "id": spec["id"],
        "lang": lang,
        "title": spec["title"][lang],
        "standfirst": spec["standfirst"][lang],
        "author": "AI",
        "dateISO": spec.get("dateISO", "2026-11-29"),
        "date": spec.get("date", {"sl": "29. november 2026", "en": "29 November 2026"})[lang],
        "blocks": blocks,
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    entries = []
    for spec in ARTICLES:
        for lang in ("sl", "en"):
            doc = compose(spec, lang)
            path = OUT / f"{spec['id']}-{lang}.json"
            path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print("wrote", path.relative_to(ROOT), path.stat().st_size, "bytes")
        entries.append({
            "id": spec["id"],
            "languages": ["sl", "en"],
            "title": spec["title"],
            "standfirst": spec["standfirst"],
            "date": spec.get("date", {"sl": "29. november 2026", "en": "29 November 2026"}),
            "dateISO": spec.get("dateISO", "2026-11-29"),
            "files": {lang: f"data/penPaper/{spec['id']}-{lang}.json" for lang in ("sl", "en")},
            "pdf": spec["pdf"],
            "figures": spec["figures"],
            "pair": bool(spec.get("pair")),
        })
    index = {"articles": entries, "note": SHELF_NOTE}
    p = OUT / "index.json"
    p.write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", p.relative_to(ROOT), p.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
