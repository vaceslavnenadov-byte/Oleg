// Пользователь: покупатель или администратор
const { Schema, model } = require('mongoose');

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    // Хеш bcrypt; по умолчанию не выбирается из базы
    password: { type: String, required: true, select: false },
    name: { type: String, trim: true, maxlength: 60, default: '' },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // Виртуальные рубли; целое число, не может уйти в минус
    balance: { type: Number, default: 0, min: 0 },
    bonusPoints: { type: Number, default: 0, min: 0 },
    isBlocked: { type: Boolean, default: false },
    // Увеличивается при смене пароля — старые токены перестают действовать
    tokenVersion: { type: Number, default: 0 },
    favoriteTeams: [{ type: Schema.Types.ObjectId, ref: 'Team' }],
    favoritePlayers: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    // Запомненные размеры для быстрого выбора на карточке
    savedSizes: {
      apparel: { type: String, default: '' },
      shoesUS: { type: String, default: '' },
    },
    // Последний адрес доставки — подставляется при оформлении
    lastAddress: {
      city: { type: String, default: '' },
      street: { type: String, default: '' },
      zip: { type: String, default: '' },
      recipient: { type: String, default: '' },
      phone: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

// Безопасное представление для отправки клиенту
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id,
    email: this.email,
    name: this.name,
    role: this.role,
    balance: this.balance,
    bonusPoints: this.bonusPoints,
    favoriteTeams: this.favoriteTeams,
    favoritePlayers: this.favoritePlayers,
    savedSizes: this.savedSizes,
    lastAddress: this.lastAddress,
    createdAt: this.createdAt,
  };
};

module.exports = model('User', userSchema);
