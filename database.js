const { Sequelize, DataTypes } = require('sequelize');

const sequelize = new Sequelize('octobot', 'root', '', {
  host: 'localhost',
  dialect: 'mysql',
  logging: false
});

// Модель пользователя
const User = sequelize.define('User', {
  telegram_id: {
    type: DataTypes.BIGINT,
    allowNull: false,
    unique: true
  },
  username: {
    type: DataTypes.STRING,
    allowNull: true
  },
  first_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  last_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  role: {
    type: DataTypes.INTEGER,
    defaultValue: 0, // 0 - Юзер, 1 - Администратор
    allowNull: false
  }
});

// Модель FAQ
const FAQ = sequelize.define('FAQ', {
  question: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  answer: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  section: {
    type: DataTypes.STRING,
    allowNull: false
  }
});

// Модель заявки
const Ticket = sequelize.define('Ticket', {
  user_id: {
    type: DataTypes.BIGINT,
    allowNull: false
  },
  status: {
    type: DataTypes.ENUM('open', 'closed'),
    defaultValue: 'open'
  },
  first_message: {
    type: DataTypes.TEXT,
    allowNull: true
  }
});

// Модель сообщений заявки
const TicketMessage = sequelize.define('TicketMessage', {
  ticket_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  is_from_user: {
    type: DataTypes.BOOLEAN,
    allowNull: false
  },
  message_text: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  file_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  file_type: {
    type: DataTypes.STRING,
    allowNull: true
  }
});

// Связи
Ticket.hasMany(TicketMessage, { foreignKey: 'ticket_id', as: 'messages' });
TicketMessage.belongsTo(Ticket, { foreignKey: 'ticket_id' });

module.exports = {
  sequelize,
  User,
  FAQ,
  Ticket,
  TicketMessage
};