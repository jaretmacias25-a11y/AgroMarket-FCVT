# Prueba de uso: sigue los pasos del manual de usuario en el entorno Docker (docker compose up -d --build).
# Requisitos: pip install playwright && playwright install chromium. Uso: python pruebas-uso/prueba_manual.py
# Necesita la base recien cargada: docker compose down -v && docker compose up -d --build
import re, json, urllib.request
from playwright.sync_api import sync_playwright
U='http://localhost:8080'; API='http://localhost:5005/api'
R=[]
def ok(c,m): R.append(('OK' if c else 'FALLA',m)); print(('OK   ' if c else 'FALLA'),m)
def api(path,tok):
    q=urllib.request.Request(API+path,headers={'Authorization':'Bearer '+tok}); return json.load(urllib.request.urlopen(q))
def tok(e,c):
    q=urllib.request.Request(API+'/auth/login',data=json.dumps({'email':e,'contrasena':c}).encode(),headers={'Content-Type':'application/json'},method='POST'); return json.load(urllib.request.urlopen(q))['token']
T=tok('admin@agromarket.com','Admin123*')
def stock(nombre): return next(p['stock'] for p in api('/productos',T) if p['nombre']==nombre)
def aviso(pg,texto,t=4000):
    try: pg.get_by_text(texto,exact=False).first.wait_for(timeout=t); return True
    except Exception: return False
def login(pg,e,c):
    pg.goto(U+'/login'); pg.fill('input[type=email]',e); pg.fill('input[type=password]',c); pg.click('button[type=submit]'); pg.wait_for_timeout(2000)
def menu(pg,n): pg.get_by_role('link',name=re.compile('^'+n+'$',re.I)).click(); pg.wait_for_timeout(1200)
def agregar(pg,busq,nombre):
    pg.fill('#buscarProducto',busq); pg.wait_for_timeout(300)
    pg.get_by_role('option').filter(has_text=nombre).get_by_role('button').click(); pg.wait_for_timeout(300)
dlg=lambda pg: pg.get_by_role('dialog')

with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1366,'height':860},accept_downloads=True); pg=ctx.new_page()
    errores=[]; pg.on('console',lambda m: errores.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
    # --- Ingreso
    login(pg,'admin@agromarket.com','incorrecta')
    ok('/login' in pg.url and aviso(pg,'Correo o contraseña incorrectos'),'Ingreso: contraseña mala muestra error')
    login(pg,'luis@agromarket.com','Vende123*')
    ok('/login' in pg.url and aviso(pg,'inactivo'),'Ingreso: usuario desactivado no entra')
    login(pg,'admin@agromarket.com','Admin123*')
    ok(pg.url.rstrip('/')==U and pg.get_by_role('link',name='Gastos').count()==1,'Ingreso: admin entra y ve el menú completo con Gastos')
    # --- Venta contado
    s0=stock('Queso fresco 1 lb')
    menu(pg,'VENTAS'); pg.get_by_role('button',name='Nueva venta').click(); pg.wait_for_timeout(1000)
    agregar(pg,'queso fresco','Queso fresco 1 lb')
    pg.get_by_role('button',name='Aumentar cantidad').first.click()
    pg.get_by_role('button',name='Efectivo').click(); pg.get_by_role('button',name='Consumidor final').click()
    pg.get_by_role('button',name='Confirmar venta').click()
    ok(aviso(pg,'Venta registrada correctamente'),'Venta al contado: mensaje de confirmación')
    ok(stock('Queso fresco 1 lb')==s0-2,f'Venta al contado: stock bajó de {s0} a {s0-2}')
    # --- Venta por código de barras
    pg.goto(U+'/ventas/nueva'); pg.wait_for_timeout(1000)
    agregar(pg,'7861001000011','Leche entera 1 L')
    ok(pg.get_by_text('Leche entera 1 L').count()>0,'Venta: búsqueda por código de barras agrega el producto')
    # --- Tope de stock
    pg.goto(U+'/ventas/nueva'); pg.wait_for_timeout(1000)
    agregar(pg,'agua','Agua sin gas 600 ml')
    for _ in range(6): 
        btn=pg.get_by_role('button',name='Aumentar cantidad').first
        if btn.is_enabled(): btn.click()
    tot=pg.get_by_text('Total de la venta').locator('xpath=..').inner_text()
    cant=round(float(re.search(r'\$([\d.,]+)',tot).group(1).replace('.','').replace(',','.'))/0.5)
    ok(cant==3,f'Venta: no deja pasar el stock (Agua tiene 3, el carrito quedó en {cant} tras 6 clics en +)')
    # --- Crédito sin cliente
    pg.get_by_role('button',name='Crédito').click(); pg.get_by_role('button',name='Consumidor final').click()
    pg.get_by_role('button',name='Confirmar venta').click()
    ok(aviso(pg,'requieren un cliente registrado'),'Crédito con Consumidor final: muestra el error')
    # --- Crédito con cliente bloqueado
    pg.get_by_role('button',name='Cliente registrado').click(); pg.fill('input[placeholder="Buscar por nombre o cédula"]','Carlos'); pg.wait_for_timeout(400)
    pg.get_by_role('button',name=re.compile('Carlos Mendoza')).first.click(); pg.wait_for_timeout(300)
    pg.get_by_role('button',name='Confirmar venta').click()
    ok(aviso(pg,'bloqueado'),'Crédito a cliente bloqueado: muestra el error')
    # --- Crédito válido
    pg.get_by_role('button',name=re.compile('Carlos Mendoza')).count()
    pg.fill('input[placeholder="Buscar por nombre o cédula"]',''); pg.fill('input[placeholder="Buscar por nombre o cédula"]','Lucía'); pg.wait_for_timeout(400)
    pg.get_by_role('button',name=re.compile('Lucía Alcívar')).first.click(); pg.wait_for_timeout(300)
    pg.get_by_role('button',name='Confirmar venta').click()
    ok(aviso(pg,'Venta registrada correctamente'),'Venta a crédito a cliente válido')
    cli=[c for c in api('/clientes',T) if c['nombre']=='Lucía Alcívar'][0]['id']
    cr=api(f'/creditos?clienteId={cli}',T)
    ok(len(cr)==1 and cr[0]['estado']=='Pendiente','Venta a crédito: se abrió el crédito Pendiente')
    # --- Cancelar venta
    sA=stock('Agua sin gas 600 ml')
    menu(pg,'VENTAS'); pg.wait_for_timeout(500)
    fila=pg.locator('xpath=//*[contains(@class,"fila")][.//*[contains(text(),"Agua sin gas")]][.//*[@title="Cancelar venta"]]').last
    fila.locator('[title="Cancelar venta"]').click(); pg.wait_for_timeout(300)
    dlg(pg).get_by_role('button',name='Cancelar venta').click()
    ok(aviso(pg,'stock devuelto'),'Cancelar venta: mensaje de stock devuelto')
    ok(stock('Agua sin gas 600 ml')>sA,f'Cancelar venta: el stock volvió ({sA} a {stock("Agua sin gas 600 ml")})')
    crs=api(f'/creditos?clienteId={cli}',T); ok(len(crs)==0 or crs[0]['saldoPendiente']==0,f'Cancelar venta a crédito: su crédito se cierra ({len(crs)} abiertos)')
    cli=[c for c in api('/clientes',T) if c['nombre']=='José Delgado'][0]['id']
    # --- Inventario
    menu(pg,'INVENTARIO'); pg.get_by_role('button',name='Agregar producto').click(); pg.wait_for_timeout(800)
    pg.fill('#codigoBarras','7861001000141'); pg.fill('#nombre','Yogurt de mora 1 L'); pg.select_option('#idCategoria',label='Lacteos')
    pg.fill('#precioCompra','1.90'); pg.fill('#precioVenta','2.60'); pg.fill('#stock','0'); pg.fill('#stockMinimo','5')
    pg.get_by_role('button',name='Registrar producto').click(); pg.wait_for_timeout(1500)
    ok(any(x['nombre']=='Yogurt de mora 1 L' for x in api('/productos',T)),'Inventario: producto nuevo registrado')
    pg.goto(U+'/inventario/nuevo'); pg.wait_for_timeout(800)
    pg.fill('#codigoBarras','7861001000141'); pg.fill('#nombre','Duplicado'); pg.select_option('#idCategoria',label='Lacteos')
    pg.fill('#precioCompra','1'); pg.fill('#precioVenta','2'); pg.fill('#stock','1'); pg.fill('#stockMinimo','1')
    pg.get_by_role('button',name='Registrar producto').click(); pg.wait_for_timeout(1500)
    ok(not any(x['nombre']=='Duplicado' for x in api('/productos',T)),'Inventario: rechaza código de barras repetido')
    # --- Compra Pendiente -> Entregado
    menu(pg,'COMPRAS'); pg.get_by_role('button',name='Registrar compra').click(); pg.wait_for_timeout(1000)
    pg.select_option('#proveedor',label='Lácteos del Valle'); pg.fill('#fechaEntrega','2026-12-20')
    pg.fill('input[placeholder="Producto #1"]','Yogurt de mora'); pg.wait_for_timeout(400)
    pg.get_by_text('Yogurt de mora 1 L',exact=False).last.click(); pg.wait_for_timeout(300)
    pg.locator('input[placeholder="0"]').first.fill('12')
    pg.get_by_role('button',name='Confirmar compra').click()
    ok(aviso(pg,'Compra registrada correctamente'),'Compra: registrada')
    ok(stock('Yogurt de mora 1 L')==0,'Compra Pendiente: todavía no suma stock')
    pg.goto(U+'/compras'); pg.wait_for_timeout(1200)
    fila=pg.locator('xpath=//select[option[.="Pendiente"]][not(option[.="Todos los estados"])]').first
    fila.select_option(label='Entregado'); pg.wait_for_timeout(1500)
    ok(aviso(pg,'stock se actualizó'),'Compra a Entregado: mensaje de stock actualizado')
    ok(stock('Yogurt de mora 1 L')==12,f'Compra entregada: stock del producto = {stock("Yogurt de mora 1 L")} (esperado 12)')
    # --- Compras canceladas no suman y el kardex guarda el usuario
    import datetime as _dt
    hoy=_dt.date.today()
    esp=sum(c['total'] for c in api('/compras',T) if c['estado']!='Cancelado' and _dt.datetime.fromisoformat(c['fecha'].replace('Z','+00:00')).astimezone().date().replace(day=1)==hoy.replace(day=1))
    pg.goto(U+'/compras'); pg.wait_for_timeout(1500)
    tarjeta=pg.get_by_text('Total compras del mes').locator('xpath=..').inner_text()
    ok(f'{esp:,.2f}'.replace(',','X').replace('.',',').replace('X','.') in tarjeta,f'Compras: el total del mes no suma las canceladas ({tarjeta.split(chr(10))[-1]} esperado {esp:.2f})')
    mov=api('/movimientos-inventario',T)[-1]
    ok(mov.get('usuarioId'),'Kardex: el último movimiento guarda quién lo hizo')
    pg.goto(U+'/reportes'); pg.wait_for_timeout(1500); pg.get_by_role('button',name=re.compile('Kardex')).click(); pg.wait_for_timeout(1500)
    ok(pg.locator('div[class*="fila"]').filter(has_text='Administrador').count()>0,'Kardex: la columna Usuario muestra el nombre')
    # --- Abonos
    menu(pg,'CRÉDITOS'); pg.wait_for_timeout(500)
    pg.fill('input[placeholder="Nombre, cédula, correo o teléfono..."]','José'); pg.wait_for_timeout(500)
    pg.locator('[title="Registrar pago"]').first.click(); pg.wait_for_timeout(300)
    d=dlg(pg); d.locator('input').first.fill('999'); d.get_by_role('button',name='Registrar pago').click()
    ok(aviso(pg,'no puede superar el saldo'),'Abono mayor al saldo: muestra el error')
    d.locator('input').first.fill('1'); d.get_by_role('button',name='Registrar pago').click()
    ok(aviso(pg,'Pago registrado correctamente'),'Abono válido registrado')
    ok(api(f'/creditos?clienteId={cli}',T)[0]['estado']=='Parcial','Abono: crédito pasa a Pago parcial')
    # --- Abono único a varios créditos del cliente
    maria=[c for c in api('/clientes',T) if c['nombre']=='María López'][0]['id']
    crm=sorted([c for c in api(f'/creditos?clienteId={maria}',T) if c['saldoPendiente']>0],key=lambda c:c['fechaVencimiento'])
    ok(len(crm)==2,f'Abono único: María tiene {len(crm)} créditos abiertos (esperado 2)')
    ok(pg.locator('[title^="Abonar a todos los créditos del cliente"]').count()==0,'Créditos: el botón de abono único no sale para un cliente con un solo crédito')
    pg.fill('input[placeholder="Nombre, cédula, correo o teléfono..."]','María'); pg.wait_for_timeout(500)
    ok(pg.locator('[title^="Abonar a todos los créditos del cliente"]').count()>0,'Créditos: botón de abono único para un cliente con varios créditos')
    menu(pg,'CLIENTES'); pg.fill('input[placeholder="Nombre, cédula o ID..."]','María'); pg.wait_for_timeout(500)
    pg.locator('[title="Abonar a los créditos del cliente"]').first.click(); pg.wait_for_timeout(400)
    d=dlg(pg); d.locator('#abono-monto').fill('999'); d.get_by_role('button',name='Registrar abono').click()
    ok(aviso(pg,'no puede superar el saldo total'),'Abono único: monto mayor al saldo total muestra el error')
    primero=crm[0]['saldoPendiente']; d.locator('#abono-monto').fill(f'{primero+1:.2f}'); pg.wait_for_timeout(300)
    ok(d.get_by_text('Pagado',exact=True).count()==1,'Abono único: la vista previa marca como pagado el crédito que vence primero')
    d.get_by_role('button',name='Registrar abono').click()
    ok(aviso(pg,'registrado en 2 crédito'),'Abono único: registrado y repartido en 2 créditos')
    crm2={c['id']:c for c in api(f'/creditos?clienteId={maria}',T)}
    ok(crm2[crm[0]['id']]['estado']=='Cancelado' and crm2[crm[1]['id']]['saldoPendiente']==round(crm[1]['saldoPendiente']-1,2),
       'Abono único: paga primero el que vence antes y el resto va al siguiente')
    # --- Clientes
    menu(pg,'CLIENTES'); pg.get_by_role('button',name='Nuevo cliente').click(); pg.wait_for_timeout(700)
    pg.fill('#cedula','123'); pg.fill('#nombre','Prueba Manual'); pg.get_by_role('button',name='Registrar cliente').click(); pg.wait_for_timeout(500)
    ok(aviso(pg,'10 dígitos'),'Cliente: cédula inválida muestra error')
    pg.fill('#cedula','1310000006'); pg.get_by_role('button',name='Registrar cliente').click(); pg.wait_for_timeout(1500)
    ok(any(c['nombre']=='Prueba Manual' for c in api('/clientes',T)),'Cliente: registrado')
    pg.goto(U+'/clientes'); pg.wait_for_timeout(1000)
    pg.fill('input[placeholder="Nombre, cédula o ID..."]','Prueba Manual'); pg.wait_for_timeout(400)
    pg.locator('[title="Editar"]').first.click(); pg.wait_for_timeout(300)
    dlg(pg).get_by_role('button',name='Bloquear cliente').click(); pg.wait_for_timeout(1200)
    ok([c for c in api('/clientes',T) if c['nombre']=='Prueba Manual'][0]['bloqueado'],'Cliente: bloqueado desde Editar')
    # --- Proveedor desactivar/activar
    pg.goto(U+'/proveedores'); pg.wait_for_timeout(1000)
    pg.fill('input[placeholder="Nombre, RUC o correo..."]','Avícola'); pg.wait_for_timeout(400)
    pg.locator('[title="Editar"]').first.click(); pg.wait_for_timeout(300)
    dlg(pg).locator('input[type=checkbox]').first.click(); pg.wait_for_timeout(1200)
    act=[x for x in api('/proveedores',T) if x['nombre']=='Avícola Manabí'][0]['activo']
    ok(act is False,'Proveedor: desactivado desde Editar')
    if dlg(pg).count()==0:
        pg.locator('[title="Editar"]').first.click(); pg.wait_for_timeout(300)
    dlg(pg).locator('input[type=checkbox]').first.click(); pg.wait_for_timeout(1200)
    ok([x for x in api('/proveedores',T) if x['nombre']=='Avícola Manabí'][0]['activo'],'Proveedor: reactivado desde Editar')
    if dlg(pg).count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    if dlg(pg).count(): dlg(pg).get_by_role('button',name='Cancelar').click()
    # --- Usuarios
    menu(pg,'USUARIOS'); pg.get_by_role('button',name='Nuevo usuario').click(); pg.wait_for_timeout(700)
    pg.fill('#nombre','Vendedor Prueba'); pg.select_option('#rol',label='Vendedor'); pg.fill('#email','prueba@agromarket.com'); pg.fill('#contrasena','abc'); pg.fill('#confirmar','abc')
    pg.get_by_role('button',name='Registrar usuario').click(); pg.wait_for_timeout(500)
    ok(aviso(pg,'Mínimo 6 caracteres'),'Usuario: contraseña corta muestra error')
    pg.fill('#contrasena','Prueba123'); pg.fill('#confirmar','Prueba123'); pg.get_by_role('button',name='Registrar usuario').click(); pg.wait_for_timeout(1500)
    ok(any(u['email']=='prueba@agromarket.com' for u in api('/usuarios',T)),'Usuario: vendedor nuevo registrado')
    # --- Reportes
    menu(pg,'REPORTES'); pg.get_by_role('button',name='Cierre Diario').click(); pg.wait_for_timeout(1000)
    color=pg.get_by_role('button',name='Cierre Diario').evaluate("e=>getComputedStyle(e).color")
    ok(color in ('rgb(255, 255, 255)',),f'Reportes: el botón activo se lee (color {color})')
    ok(aviso(pg,'SALDO ESPERADO EN CAJA'),'Reportes: Cierre Diario se abre')
    with pg.expect_download() as dl: pg.get_by_role('button',name='Excel').click()
    ok(dl.value.suggested_filename.endswith('.csv'),f'Reportes: Excel descarga {dl.value.suggested_filename}')
    pg.get_by_role('button',name='Cerrar sesión').click(); pg.wait_for_timeout(800)
    ok('/login' in pg.url,'Cerrar sesión vuelve a la pantalla de ingreso')
    # --- Vendedor
    login(pg,'prueba@agromarket.com','Prueba123')
    links=[a.strip().upper() for a in pg.locator('nav a').all_inner_texts()]
    ok('USUARIOS' not in links and 'GASTOS' not in links and 'REPORTES' not in links,f'Vendedor: menú {links}')
    pg.goto(U+'/reportes'); pg.wait_for_timeout(800); ok(pg.url.rstrip('/')==U,'Vendedor: /reportes lo devuelve al Inicio')
    pg.goto(U+'/gastos'); pg.wait_for_timeout(800); ok(pg.url.rstrip('/')==U,'Vendedor: /gastos lo devuelve al Inicio')
    menu(pg,'VENTAS'); ok(pg.locator('[title="Cancelar venta"]').count()==0,'Vendedor: no ve el botón Cancelar venta')
    pg.get_by_role('button',name='Nueva venta').click(); pg.wait_for_timeout(800)
    ok(aviso(pg,'¿Cómo deseas registrar la venta?'),'Vendedor: pregunta el modo de ingreso')
    pg.get_by_text('Ingreso manual').click(); pg.wait_for_timeout(500)
    ok(pg.locator('#fechaHora').count()==0 or not pg.locator('#fechaHora').is_editable(),'Vendedor: no puede cambiar la fecha')
    agregar(pg,'chifles','Chifles 150 g'); pg.get_by_role('button',name='Confirmar venta').click()
    ok(aviso(pg,'Venta registrada correctamente'),'Vendedor: venta registrada')
    menu(pg,'CRÉDITOS'); pg.fill('input[placeholder="Nombre, cédula, correo o teléfono..."]','José'); pg.wait_for_timeout(500)
    pg.locator('[title="Registrar pago"]').first.click(); d=dlg(pg); d.locator('input').first.fill('1'); d.get_by_role('button',name='Registrar pago').click()
    ok(aviso(pg,'Pago registrado correctamente'),'Vendedor: abono registrado')
    menu(pg,'CLIENTES'); pg.locator('[title="Editar"]').first.click(); pg.wait_for_timeout(300)
    ok(dlg(pg).get_by_role('button',name=re.compile('loquear cliente')).count()==0,'Vendedor: no puede bloquear clientes')
    ok(not errores,f'Sin errores de consola ({errores[:3]})')
    b.close()
fallas=[m for e,m in R if e!='OK']; print(f'\n{len(R)-len(fallas)}/{len(R)} OK'); pass
