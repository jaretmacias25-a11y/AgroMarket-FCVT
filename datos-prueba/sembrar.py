"""Carga datos de ejemplo en AgroMarket FCVT a través de la API.

Sirve para probar el sistema en local (Docker) sin tocar la base de producción.
Solo usa la biblioteca estándar de Python.

Uso fuera de Docker:  API_URL=http://localhost:5005/api python sembrar.py
Si la base ya tiene productos, no hace nada.
"""
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

BASE = os.environ.get("API_URL", "http://localhost:5005/api").rstrip("/")
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@agromarket.com")
ADMIN_CLAVE = os.environ.get("ADMIN_CLAVE", "Admin123*")
CLAVE_VENDEDORES = "Vende123*"

azar = random.Random(2026)  # siempre los mismos datos
ahora = datetime.now(timezone.utc).replace(hour=15, minute=0, second=0, microsecond=0)


def iso(fecha):
    return fecha.strftime("%Y-%m-%dT%H:%M:%SZ")


def hace(dias, hora=15):
    return iso((ahora - timedelta(days=dias)).replace(hour=hora))


def req(metodo, ruta, cuerpo=None, token=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    peticion = urllib.request.Request(BASE + ruta, data=datos, method=metodo)
    peticion.add_header("Content-Type", "application/json")
    if token:
        peticion.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(peticion, timeout=30) as r:
            texto = r.read().decode()
            return json.loads(texto) if texto else None
    except urllib.error.HTTPError as e:
        sys.exit(f"Error {e.code} en {metodo} {ruta}: {e.read().decode()[:300]}")


def esperar_api():
    for _ in range(90):
        try:
            with urllib.request.urlopen(BASE + "/estado", timeout=5) as r:
                if r.status == 200:
                    return
        except Exception:
            pass
        time.sleep(2)
    sys.exit("La API no respondió a tiempo")


def cedula(base9):
    """Cédula ecuatoriana válida (dígito verificador módulo 10) a partir de 9 dígitos."""
    total = 0
    for i, d in enumerate(base9):
        n = int(d) * (2 if i % 2 == 0 else 1)
        total += n - 9 if n > 9 else n
    return base9 + str((10 - total % 10) % 10)


print(f"Conectando con {BASE} ...")
esperar_api()
adm = req("POST", "/auth/login", {"email": ADMIN_EMAIL, "contrasena": ADMIN_CLAVE})["token"]

if req("GET", "/productos", token=adm):
    print("La base ya tiene datos; no se cargó nada. Para empezar de cero: docker compose down -v")
    sys.exit(0)

# ---------------------------------------------------------------- usuarios
print("Usuarios ...")
req("POST", "/usuarios", {"nombre": "Juan Ramírez", "email": "juan@agromarket.com", "contrasena": CLAVE_VENDEDORES,
                          "rol": 2, "cedula": cedula("131245678"), "telefono": "0991112233"}, adm)
req("POST", "/usuarios", {"nombre": "Ana Cedeño", "email": "ana@agromarket.com", "contrasena": CLAVE_VENDEDORES,
                          "rol": 2, "cedula": cedula("131398765"), "telefono": "0984455667"}, adm)
luis = req("POST", "/usuarios", {"nombre": "Luis Pin", "email": "luis@agromarket.com", "contrasena": CLAVE_VENDEDORES,
                                 "rol": 2, "cedula": cedula("130854321"), "telefono": "0977788990"}, adm)["id"]
req("PUT", f"/usuarios/{luis}", {"nombre": "Luis Pin", "email": "luis@agromarket.com", "rol": 2,
                                 "cedula": cedula("130854321"), "telefono": "0977788990", "activo": False}, adm)

# ---------------------------------------------------------------- productos
print("Productos ...")
categorias = {c["nombre"]: c["id"] for c in req("GET", "/categorias", token=adm)}
catalogo = [
    # código, nombre, precio compra, precio venta, stock, stock mínimo, categoría
    ("7861001000011", "Leche entera 1 L", 0.90, 1.25, 160, 20, "Lacteos"),
    ("7861001000028", "Queso fresco 1 lb", 2.50, 3.50, 90, 10, "Lacteos"),
    ("7861001000035", "Yogurt natural 1 L", 1.80, 2.50, 70, 8, "Lacteos"),
    ("7861001000042", "Mantequilla 250 g", 1.60, 2.25, 6, 8, "Lacteos"),
    ("7861001000059", "Queso mozzarella 500 g", 3.20, 4.50, 45, 6, "Lacteos"),
    ("INT-HUEVOS-30", "Cubeta de huevos (30)", 3.20, 4.00, 80, 10, "Agricola"),
    ("INT-PLATANO", "Racimo de plátano verde", 4.00, 6.00, 30, 4, "Agricola"),
    ("INT-POLLO-KG", "Pollo criollo (kg)", 3.00, 4.20, 50, 5, "Agricola"),
    ("INT-ABONO-25", "Abono orgánico 25 kg", 6.00, 9.00, 25, 3, "Agricola"),
    ("7861001000066", "Jugo de naranja 1 L", 1.20, 1.80, 60, 8, "Bebidas"),
    ("7861001000073", "Agua sin gas 600 ml", 0.25, 0.50, 3, 12, "Bebidas"),
    ("7861001000080", "Café de altura 250 g", 2.80, 4.00, 30, 4, "Bebidas"),
    ("7861001000097", "Chifles 150 g", 0.45, 0.75, 80, 10, "Snacks"),
    ("7861001000103", "Maní tostado 200 g", 0.80, 1.25, 40, 5, "Snacks"),
    ("7861001000110", "Manjar de leche 500 g", 2.00, 3.00, 4, 5, "Postres"),
    ("7861001000127", "Dulce de guayaba 300 g", 1.30, 2.00, 25, 3, "Postres"),
]
productos = {}
stock = {}
for cod, nombre, pc, pv, st, mi, cat in catalogo:
    pid = req("POST", "/productos", {"codigoBarras": cod, "nombre": nombre, "precioCompra": pc, "precioVenta": pv,
                                     "idCategoria": categorias[cat], "descripcion": "", "stock": st,
                                     "stockMinimo": mi}, adm)["id"]
    productos[nombre] = {"id": pid, "precio": pv, "minimo": mi}
    stock[nombre] = st

# Estos quedan con stock bajo a propósito (para probar las alertas)
bajo_stock = {"Mantequilla 250 g", "Agua sin gas 600 ml", "Manjar de leche 500 g"}
vendibles = [n for n in productos if n not in bajo_stock]


def detalles_al_azar(maximo_items=3):
    elegidos = azar.sample(vendibles, azar.randint(1, maximo_items))
    detalles = []
    for nombre in elegidos:
        cantidad = azar.randint(1, 4)
        if stock[nombre] - cantidad <= productos[nombre]["minimo"]:
            continue
        stock[nombre] -= cantidad
        detalles.append({"productoId": productos[nombre]["id"], "cantidad": cantidad,
                         "precioUnitario": productos[nombre]["precio"]})
    return detalles


# ---------------------------------------------------------------- clientes
print("Clientes ...")
datos_clientes = [
    ("130912345", "María López", "0991234567", "maria.lopez@correo.com"),
    ("131056789", "Pedro Zambrano", "0987654321", ""),
    ("130765432", "Rosa Mero", "0961122334", "rosa.mero@correo.com"),
    ("131187654", "José Delgado", "0993344556", ""),
    ("130623456", "Carmen Vélez", "0985566778", "carmen.velez@correo.com"),
    ("131334567", "Carlos Mendoza", "0972233445", ""),
    ("130498765", "Lucía Alcívar", "0998877665", "lucia.alcivar@correo.com"),
    ("131276543", "Fernando Macías", "0964455662", ""),
]
clientes = {}
for base, nombre, tel, correo in datos_clientes:
    clientes[nombre] = req("POST", "/clientes", {"cedula": cedula(base), "nombre": nombre, "telefono": tel,
                                                 "correo": correo}, adm)["id"]

# ---------------------------------------------------------------- ventas de los últimos 6 meses
print("Ventas de los últimos 6 meses ...")
metodos = ["Efectivo", "Efectivo", "Efectivo", "TarjetaDebito", "TransferenciaBancaria"]
ventas_contado = []
for dias in sorted(azar.sample(range(2, 180), 55), reverse=True):
    detalles = detalles_al_azar()
    if not detalles:
        continue
    cuerpo = {"metodoPago": azar.choice(metodos), "esCredito": False, "detalles": detalles,
              "fecha": hace(dias, azar.randint(13, 22))}
    if azar.random() < 0.4:
        cuerpo["clienteId"] = clientes[azar.choice(list(clientes))]
    ventas_contado.append(req("POST", "/ventas", cuerpo, adm)["id"])

# Una venta cancelada (devuelve el stock)
req("PATCH", f"/ventas/{ventas_contado[-1]}/estado", {"estado": "Cancelada"}, adm)

# ---------------------------------------------------------------- ventas a crédito
print("Créditos ...")


def venta_credito(cliente, dias, abonos=()):
    vid = req("POST", "/ventas", {"metodoPago": "Credito", "esCredito": True, "clienteId": clientes[cliente],
                                  "detalles": detalles_al_azar(2) or detalles_al_azar(2),
                                  "fecha": hace(dias)}, adm)["id"]
    credito = req("GET", f"/ventas/{vid}", token=adm)
    creditos = [c for c in req("GET", f"/creditos?clienteId={clientes[cliente]}", token=adm) if c["ventaId"] == vid]
    for monto, obs in abonos:
        req("POST", f"/creditos/{creditos[0]['id']}/pagos",
            {"monto": monto, "metodoPago": "Efectivo", "observacion": obs}, adm)
    return credito


venta_credito("Pedro Zambrano", 120)                                   # vencido sin pagos
venta_credito("Rosa Mero", 75, [(2.00, "Abono inicial")])               # vencido con abono
venta_credito("María López", 25, [(1.50, "Primer abono")])              # vence en ~5 días (aviso)
venta_credito("María López", 3)                                        # segundo crédito: sirve para el abono único
venta_credito("José Delgado", 10)                                      # vigente
venta_credito("Carmen Vélez", 40)                                      # se paga completo abajo
for c in req("GET", f"/creditos?clienteId={clientes['Carmen Vélez']}", token=adm):
    if c["saldoPendiente"] > 0:
        req("POST", f"/creditos/{c['id']}/pagos",
            {"monto": c["saldoPendiente"], "metodoPago": "TransferenciaBancaria", "observacion": "Pago total"}, adm)

# Cliente bloqueado (no puede comprar a crédito)
req("PATCH", f"/clientes/{clientes['Carlos Mendoza']}/bloqueo", {"bloqueado": True}, adm)

# ---------------------------------------------------------------- ventas de hoy de los vendedores
print("Ventas de hoy de los vendedores ...")
for correo, cantidad in [("juan@agromarket.com", 3), ("ana@agromarket.com", 2)]:
    token = req("POST", "/auth/login", {"email": correo, "contrasena": CLAVE_VENDEDORES})["token"]
    for _ in range(cantidad):
        detalles = detalles_al_azar(2)
        if detalles:
            req("POST", "/ventas", {"metodoPago": azar.choice(metodos), "esCredito": False, "detalles": detalles}, token)

# ---------------------------------------------------------------- proveedores y compras
print("Proveedores y compras ...")
proveedores = {}
for nombre, tel, correo, ruc, suministros in [
    ("Lácteos del Valle", "0990001122", "ventas@lacteosvalle.ec", "1390012345001", ["Leche", "Quesos", "Mantequilla"]),
    ("Avícola Manabí", "0983344551", "pedidos@avicolamanabi.ec", "1391234567001", ["Huevos", "Pollo"]),
    ("Distribuidora La Esperanza", "0967788992", "laesperanza@correo.com", "1390567890001", ["Bebidas", "Snacks"]),
    ("Agroinsumos Portoviejo", "0952233448", "info@agroinsumospv.ec", "1390765432001", ["Abonos", "Semillas"]),
]:
    proveedores[nombre] = req("POST", "/proveedores", {"nombre": nombre, "telefono": tel, "correo": correo,
                                                       "ruc": ruc, "suministros": suministros}, adm)["id"]
req("PATCH", f"/proveedores/{proveedores['Agroinsumos Portoviejo']}/estado", {"activo": False}, adm)


def compra(proveedor, dias_entrega, items):
    detalles = []
    for nombre, cantidad, precio in items:
        if nombre in productos:
            detalles.append({"productoId": productos[nombre]["id"], "cantidad": cantidad, "precioCompra": precio,
                             "nombreProducto": nombre})
        else:  # producto nuevo: se enlaza por código de barras al entregarse
            detalles.append({"productoId": None, "cantidad": cantidad, "precioCompra": precio,
                             "nombreProducto": nombre[0], "codigoBarras": nombre[1]})
    return req("POST", "/compras", {"proveedorId": proveedores[proveedor],
                                    "fechaEntrega": iso(ahora + timedelta(days=dias_entrega)),
                                    "detalles": detalles}, adm)["id"]


c1 = compra("Lácteos del Valle", 0, [("Leche entera 1 L", 48, 0.90), ("Queso fresco 1 lb", 20, 2.50)])
req("PATCH", f"/compras/{c1}/estado", {"estado": "Entregado"}, adm)
c2 = compra("Avícola Manabí", 0, [("Cubeta de huevos (30)", 15, 3.10)])
req("PATCH", f"/compras/{c2}/estado", {"estado": "Entregado"}, adm)
compra("Lácteos del Valle", 3, [("Mantequilla 250 g", 24, 1.55), (("Queso maduro 500 g", "7861001000134"), 12, 3.80)])
compra("Distribuidora La Esperanza", 5, [("Agua sin gas 600 ml", 48, 0.22), ("Chifles 150 g", 30, 0.45)])
c5 = compra("Distribuidora La Esperanza", 2, [("Jugo de naranja 1 L", 24, 1.15)])
req("PATCH", f"/compras/{c5}/estado", {"estado": "Cancelado"}, adm)

# ---------------------------------------------------------------- gastos mensuales
print("Gastos ...")
for mes in range(6):
    base = 30 * mes + 3
    req("POST", "/gastos", {"descripcion": "Energía eléctrica", "monto": round(azar.uniform(22, 35), 2),
                            "categoria": "Operativo", "fecha": hace(base)}, adm)
    req("POST", "/gastos", {"descripcion": "Agua potable", "monto": round(azar.uniform(8, 14), 2),
                            "categoria": "Operativo", "fecha": hace(base + 1)}, adm)
    req("POST", "/gastos", {"descripcion": "Transporte de mercadería", "monto": round(azar.uniform(10, 25), 2),
                            "categoria": "Otro", "fecha": hace(base + 10)}, adm)

print()
print("Datos de prueba cargados.")
print("  Sistema:        http://localhost:8080")
print(f"  Administrador:  {ADMIN_EMAIL} / {ADMIN_CLAVE}")
print(f"  Vendedores:     juan@agromarket.com y ana@agromarket.com / {CLAVE_VENDEDORES}")
print("  (luis@agromarket.com está desactivado: sirve para probar que no puede entrar)")
