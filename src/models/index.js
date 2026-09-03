const Rol = require('./Rol');
const Usuario = require('./Usuario');
const Empresa = require('./Empresa');
const Video = require('./Video');
const Totem = require('./Totem');
const TotemVideo = require('./TotemVideo');
const ApiKey = require('./ApiKey');
const VentaBoleto = require('./VentaBoleto');
const InteraccionTotem = require('./InteraccionTotem');
const UploadSession = require('./UploadSession');
const Devolucion = require('./Devolucion');

const LogOperacionBoleto = require('./LogOperacionBoleto');
const BeneficioApp = require('./BeneficioApp');

// Las asociaciones ya están definidas dentro de los archivos de los modelos,
// pero para asegurarnos de que se carguen todas, las importamos aquí.
// Relaciones para ApiKey
Totem.hasMany(ApiKey, { foreignKey: 'totem_id', as: 'apiKeys', onDelete: 'NO ACTION' });
ApiKey.belongsTo(Totem, { foreignKey: 'totem_id', as: 'totem', onDelete: 'NO ACTION' });

// Relaciones para VentaBoleto
Totem.hasMany(VentaBoleto, { foreignKey: 'totem_id', as: 'ventas', onDelete: 'NO ACTION' });
VentaBoleto.belongsTo(Totem, { foreignKey: 'totem_id', as: 'totem', onDelete: 'NO ACTION' });

// Relaciones para InteraccionTotem
Totem.hasMany(InteraccionTotem, { foreignKey: 'totem_id', as: 'interacciones', onDelete: 'NO ACTION' });
InteraccionTotem.belongsTo(Totem, { foreignKey: 'totem_id', as: 'totem', onDelete: 'NO ACTION' });

// Relaciones para Devolucion
Totem.hasMany(Devolucion, { foreignKey: 'totem_id', as: 'devoluciones', onDelete: 'NO ACTION' });
Devolucion.belongsTo(Totem, { foreignKey: 'totem_id', as: 'totem', onDelete: 'NO ACTION' });
Usuario.hasMany(Devolucion, { foreignKey: 'usuario_id', as: 'devoluciones_gestionadas', onDelete: 'NO ACTION' });
Devolucion.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'gestor', onDelete: 'NO ACTION' });

module.exports = {
    Rol,
    Usuario,
    Empresa,
    Video,
    Totem,
    TotemVideo,
    ApiKey,
    VentaBoleto,
    InteraccionTotem,
    UploadSession,
    Devolucion,

    LogOperacionBoleto,
    BeneficioApp
};
