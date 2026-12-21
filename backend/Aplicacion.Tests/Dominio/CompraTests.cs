using Dominio.Entidades.Compras;
using Xunit;

namespace Aplicacion.Tests.Dominio;

public sealed class CompraTests
{
    [Theory]
    [InlineData(EstadoCompra.Pendiente, EstadoCompra.Entregado, true)]
    [InlineData(EstadoCompra.Pendiente, EstadoCompra.Cancelado, true)]
    [InlineData(EstadoCompra.Entregado, EstadoCompra.Cancelado, false)]
    [InlineData(EstadoCompra.Entregado, EstadoCompra.Pendiente, false)]
    [InlineData(EstadoCompra.Cancelado, EstadoCompra.Entregado, false)]
    [InlineData(EstadoCompra.Cancelado, EstadoCompra.Pendiente, false)]
    public void CambiarEstado_RespetaTransicionesPermitidas(EstadoCompra desde, EstadoCompra hacia, bool permitido)
    {
        var compra = Compra.Crear(Guid.NewGuid());
        compra.AgregarDetalle(null, 1, 1m, "Producto");
        if (desde == EstadoCompra.Entregado) compra.CambiarEstado(EstadoCompra.Entregado);
        if (desde == EstadoCompra.Cancelado) compra.CambiarEstado(EstadoCompra.Cancelado);

        if (permitido)
        {
            compra.CambiarEstado(hacia);
            Assert.Equal(hacia, compra.Estado);
        }
        else
        {
            Assert.Throws<InvalidOperationException>(() => compra.CambiarEstado(hacia));
        }
    }

    [Fact]
    public void Detalle_SinProductoNiNombre_EsInvalido()
    {
        var compra = Compra.Crear(Guid.NewGuid());

        Assert.Throws<ArgumentException>(() => compra.AgregarDetalle(null, 1, 1m));
    }

    [Fact]
    public void Actualizar_CompraEntregada_NoSePermite()
    {
        var compra = Compra.Crear(Guid.NewGuid());
        compra.AgregarDetalle(null, 1, 1m, "Producto");
        compra.CambiarEstado(EstadoCompra.Entregado);

        Assert.Throws<InvalidOperationException>(() => compra.Actualizar(compra.ProveedorId, default, [(null, "Otro", null, 1, 1m)]));
    }
}
