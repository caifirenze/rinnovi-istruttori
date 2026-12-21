"""Genera file di prova (dati inventati) per provare l'app."""
import datetime as dt
import random
import openpyxl

random.seed(3)
soci = [
    ("1001", "NERI", "TOMMASO", 2026), ("1002", "PIERI", "EDOARDO", 2027), ("1003", "BARTOLI", "IRENE", 2025),
    ("1004", "BIANCHI", "IRENE", 2027), ("1005", "DE LUCA", "MARIA CHIARA", 2026), ("1006", "ROSSI", "MARCO", 2027),
    ("1007", "FERRARI", "GIULIA", 2026), ("1008", "ESPOSITO", "LUCA", 2027), ("1009", "ROMANO", "FRANCESCO", 2025),
    ("1010", "COLOMBO", "CHIARA", 2027), ("1011", "RICCI", "MATTEO", 2026), ("1012", "MARINO", "ELENA", 2027),
    ("1013", "GRECO", "ANDREA", 2027), ("1014", "BRUNO", "PAOLO", 2026), ("1015", "GALLO", "FEDERICA", 2027),
    ("1016", "CONTI", "STEFANO", 2027), ("1017", "MANCINI", "LORENZO", 2026), ("1018", "COSTA", "VALENTINA", 2027),
    ("1019", "ROSSI", "MARCO", 2025),  # omonimo, per provare la distinzione
]
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Soci"
ws.append(["CAI - Elenco istruttori scuola (DATI DI PROVA)"])
ws.append([])
ws.append(["Codice socio", "Cognome", "Nome", "Codice fiscale", "Data di nascita", "Categoria", "Qualifica", "Email", "Anno ultimo rinnovo"])
QUALIFICHE = ["IA", "IAL", "IS", "ISA", "INA", "INAL", "Sezionale"]
for sid, c, n, y in soci:
    cf = (c[:3] + n[:3]).upper().replace(" ", "X") + "80A01D612" + random.choice("XYZW")
    ws.append([sid, c, n, cf, dt.date(1975, 1, 1) + dt.timedelta(days=random.randint(0, 9000)), "Ordinario", random.choice(QUALIFICHE), f"{n.split()[0].lower()}.{c.split()[-1].lower()}@example.org", y])
wb.save("export_soci_finto.xlsx")

# Corso alpinismo: una riga per istruttore, date (vere date Excel) nell'intestazione
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Disponibilità A1"
dates = [dt.date(2027, 1, 10), dt.date(2027, 1, 24), dt.date(2027, 2, 7), dt.date(2027, 3, 13), dt.date(2027, 4, 11)]
ws.append(["Corso di Alpinismo A1 2027 - disponibilità istruttori"])
ws.append(["Istruttore", "Note"] + dates)
for c in ws[2][2:]:
    c.number_format = "ddd dd/mm"
rows = [
    ("lupo", ["x", "x", "", "x", "forse"]), ("Tom", ["x", "", "x", "x", ""]), ("Irene B.", ["x", "no", "x", "", ""]),
    ("Neri", ["", "", "", "", "x"]), ("Maria Chiara", ["sì", "sì", "", "", ""]), ("Bartolli", ["", "x", "", "", ""]),
    ("Marco R", ["x", "x", "x", "x", "x"]), ("Fede", ["", "?", "x", "", ""]), ("Ricci", ["x", "", "", "", ""]),
    ("Lorenzo", ["", "", "x", "x", ""]), ("TOTALE", [5, 4, 5, 4, 2]),
]
for n, v in rows:
    ws.append([n, None] + [x or None for x in v])
wb.save("disponibilita_alpinismo_finto.xlsx")

# Arrampicata: una riga per uscita, nomi scritti nella cella, date senza anno a cavallo d'anno
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Uscite"
ws.append(["Data", "Falesia", "Istruttori disponibili", "Note"])
for d, f, i, note in [
    ("sab 12/12", "Monsummano", "Irene B, Tom, Valentina", None),
    ("dom 10/01", "Candalla", "lupo + Chiara C.", "freddo"),
    ("sab 23/01", "Monte Moro", "Tom, Andrea G.?, Irene Bartoli", None),
    ("dom 7/02", "Candalla", "Paolo, Edo", None),
    ("sab 20/02", "Pietrasanta", "Luca E., Francesco", None),
]:
    ws.append([d, f, i, note])
ws2 = wb.create_sheet("Istruzioni")
ws2.append(["Scrivete il vostro nome nella colonna C"])
wb.save("disponibilita_arrampicata_finto.xlsx")
print("ok")

# Più corsi nello stesso foglio: una riga per uscita, prime colonne descrittive, poi una colonna per istruttore
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Uscite 2027"
ws.append(["Uscita", "Data", "Corso", "Tom", "Irene B.", "lupo", "Marco R", "Chiara C.", "Luca E."])
for u, d, c, *v in [
    ("Palestra di roccia", dt.date(2027, 1, 16), "AL1", "x", "", "x", "x", "", ""),
    ("Falesia Candalla", dt.date(2027, 1, 17), "Arrampicata libera", "", "x", "", "", "x", "x"),
    ("Pania della Croce", dt.date(2027, 1, 30), "AL1", "x", "x", "forse", "", "", ""),
    ("Monsummano", dt.date(2027, 2, 13), "Arrampicata libera", "", "", "x", "", "x", ""),
]:
    ws.append([u, d, c] + [x or None for x in v])
for row in ws.iter_rows(min_row=2, min_col=2, max_col=2):
    row[0].number_format = "dd/mm/yyyy"
wb.save("uscite_piu_corsi_finto.xlsx")
print("ok 2")
