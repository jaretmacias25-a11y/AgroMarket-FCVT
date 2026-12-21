using Aplicacion.Clientes.ActualizarCliente;
using Aplicacion.Clientes.CambiarBloqueoCliente;
using Aplicacion.Clientes.CrearCliente;
using Aplicacion.Clientes.EliminarCliente;
using Aplicacion.Clientes.ObtenerCliente;
using Aplicacion.Clientes.ObtenerClientes;
using Aplicacion.Compras.CambiarEstadoCompra;
using Aplicacion.Creditos.ObtenerCredito;
using Aplicacion.Gastos.ActualizarGasto;
using Aplicacion.Gastos.EliminarGasto;
using Aplicacion.Gastos.ObtenerGastos;
using Aplicacion.Gastos.RegistrarGasto;
using Aplicacion.Inventario.ObtenerMovimientos;
using Aplicacion.Proveedores.ActualizarProveedor;
using Aplicacion.Proveedores.CambiarEstadoProveedor;
using Aplicacion.Proveedores.EliminarProveedor;
using Aplicacion.Usuarios.ActualizarUsuario;
using Aplicacion.Usuarios.CrearUsuario;
using Aplicacion.Usuarios.EliminarUsuario;
using Aplicacion.Usuarios.IniciarSesion;
using Aplicacion.Usuarios.ObtenerUsuarios;
using Aplicacion.Ventas.ObtenerVenta;
using Aplicacion.Categorias.CrearCategoria;
using Aplicacion.Categorias.ObtenerCategorias;
using Aplicacion.Comun.CQRS;
using Aplicacion.Compras.RegistrarCompra;
using Aplicacion.Compras.ObtenerCompras;
using Aplicacion.Compras.ObtenerCompra;
using Aplicacion.Compras.ActualizarCompra;
using Aplicacion.Compras.EliminarCompra;
using Aplicacion.Creditos.ObtenerCreditos;
using Aplicacion.Creditos.RegistrarCredito;
using Aplicacion.Creditos.RegistrarAbonoCliente;
using Aplicacion.Creditos.RegistrarPagoCredito;
using Aplicacion.Productos.CrearProducto;
using Aplicacion.Productos.ActualizarProducto;
using Aplicacion.Productos.AjustarStock;
using Aplicacion.Productos.EliminarProducto;
using Aplicacion.Productos.ObtenerProducto;
using Aplicacion.Proveedores.CrearProveedor;
using Aplicacion.Proveedores.ObtenerProveedores;
using Aplicacion.Pedidos.CrearPedido;
using Aplicacion.Pedidos.ObtenerPedidos;
using Aplicacion.Productos.ObtenerProductos;
using Aplicacion.Ventas.RegistrarVenta;
using Aplicacion.Ventas.ObtenerVentas;
using Aplicacion.Ventas.ActualizarVenta;
using Aplicacion.Ventas.CambiarEstadoVenta;
using Microsoft.Extensions.DependencyInjection;

namespace Aplicacion;

public static class DependencyInjection
{
    public static IServiceCollection AgregarAplicacion(this IServiceCollection services)
    {
        services.AddScoped<ICommandHandler<CrearCategoriaCommand, Guid>, CrearCategoriaCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerCategoriasQuery, IReadOnlyCollection<CategoriaDto>>, ObtenerCategoriasQueryHandler>();
        services.AddScoped<ICommandHandler<CrearProductoCommand, Guid>, CrearProductoCommandHandler>();
        services.AddScoped<ICommandHandler<ActualizarProductoCommand>, ActualizarProductoCommandHandler>();
        services.AddScoped<ICommandHandler<AjustarStockCommand>, AjustarStockCommandHandler>();
        services.AddScoped<ICommandHandler<EliminarProductoCommand>, EliminarProductoCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerProductosQuery, IReadOnlyCollection<ProductoDto>>, ObtenerProductosQueryHandler>();
        services.AddScoped<IQueryHandler<ObtenerProductoQuery, ProductoDto>, ObtenerProductoQueryHandler>();
        services.AddScoped<ICommandHandler<RegistrarCreditoCommand, Guid>, RegistrarCreditoCommandHandler>();
        services.AddScoped<ICommandHandler<RegistrarPagoCreditoCommand>, RegistrarPagoCreditoCommandHandler>();
        services.AddScoped<ICommandHandler<RegistrarAbonoClienteCommand, IReadOnlyCollection<AbonoAplicadoDto>>, RegistrarAbonoClienteCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerCreditosQuery, IReadOnlyCollection<CreditoDto>>, ObtenerCreditosQueryHandler>();
        services.AddScoped<ICommandHandler<RegistrarVentaCommand, Guid>, RegistrarVentaCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerVentasQuery, IReadOnlyCollection<VentaDto>>, ObtenerVentasQueryHandler>();
        services.AddScoped<ICommandHandler<ActualizarVentaCommand>, ActualizarVentaCommandHandler>();
        services.AddScoped<ICommandHandler<CambiarEstadoVentaCommand>, CambiarEstadoVentaCommandHandler>();
        services.AddScoped<ICommandHandler<RegistrarCompraCommand, Guid>, RegistrarCompraCommandHandler>();
        services.AddScoped<ICommandHandler<ActualizarCompraCommand>, ActualizarCompraCommandHandler>();
        services.AddScoped<ICommandHandler<EliminarCompraCommand>, EliminarCompraCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerComprasQuery, IReadOnlyCollection<CompraDto>>, ObtenerComprasQueryHandler>();
        services.AddScoped<IQueryHandler<ObtenerCompraQuery, CompraDto>, ObtenerCompraQueryHandler>();
        services.AddScoped<ICommandHandler<CrearProveedorCommand, Guid>, CrearProveedorCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerProveedoresQuery, IReadOnlyCollection<ProveedorDto>>, ObtenerProveedoresQueryHandler>();
        services.AddScoped<ICommandHandler<CrearPedidoCommand, Guid>, CrearPedidoCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerPedidosQuery, IReadOnlyCollection<PedidoDto>>, ObtenerPedidosQueryHandler>();

        // Ventas y compras
        services.AddScoped<IQueryHandler<ObtenerVentaQuery, VentaDto>, ObtenerVentaQueryHandler>();
        services.AddScoped<ICommandHandler<CambiarEstadoCompraCommand>, CambiarEstadoCompraCommandHandler>();

        // Creditos
        services.AddScoped<IQueryHandler<ObtenerCreditoQuery, CreditoDto>, ObtenerCreditoQueryHandler>();

        // Clientes
        services.AddScoped<ICommandHandler<CrearClienteCommand, Guid>, CrearClienteCommandHandler>();
        services.AddScoped<ICommandHandler<ActualizarClienteCommand>, ActualizarClienteCommandHandler>();
        services.AddScoped<ICommandHandler<CambiarBloqueoClienteCommand>, CambiarBloqueoClienteCommandHandler>();
        services.AddScoped<ICommandHandler<EliminarClienteCommand>, EliminarClienteCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerClientesQuery, IReadOnlyCollection<ClienteDto>>, ObtenerClientesQueryHandler>();
        services.AddScoped<IQueryHandler<ObtenerClienteQuery, ClienteDto>, ObtenerClienteQueryHandler>();

        // Proveedores
        services.AddScoped<ICommandHandler<ActualizarProveedorCommand>, ActualizarProveedorCommandHandler>();
        services.AddScoped<ICommandHandler<CambiarEstadoProveedorCommand>, CambiarEstadoProveedorCommandHandler>();
        services.AddScoped<ICommandHandler<EliminarProveedorCommand>, EliminarProveedorCommandHandler>();

        // Usuarios y autenticacion
        services.AddScoped<ICommandHandler<IniciarSesionCommand, SesionDto>, IniciarSesionCommandHandler>();
        services.AddScoped<ICommandHandler<CrearUsuarioCommand, Guid>, CrearUsuarioCommandHandler>();
        services.AddScoped<ICommandHandler<ActualizarUsuarioCommand>, ActualizarUsuarioCommandHandler>();
        services.AddScoped<ICommandHandler<EliminarUsuarioCommand>, EliminarUsuarioCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerUsuariosQuery, IReadOnlyCollection<UsuarioDto>>, ObtenerUsuariosQueryHandler>();

        // Gastos e inventario (reportes)
        services.AddScoped<ICommandHandler<RegistrarGastoCommand, Guid>, RegistrarGastoCommandHandler>();
        services.AddScoped<ICommandHandler<ActualizarGastoCommand>, ActualizarGastoCommandHandler>();
        services.AddScoped<ICommandHandler<EliminarGastoCommand>, EliminarGastoCommandHandler>();
        services.AddScoped<IQueryHandler<ObtenerGastosQuery, IReadOnlyCollection<GastoDto>>, ObtenerGastosQueryHandler>();
        services.AddScoped<IQueryHandler<ObtenerMovimientosQuery, IReadOnlyCollection<MovimientoInventarioDto>>, ObtenerMovimientosQueryHandler>();

        return services;
    }
}
