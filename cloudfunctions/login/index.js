const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

async function ensureUsersCollection() {
  try {
    await db.collection('brm_users').limit(1).get();
  } catch (error) {
    const message = `${error && (error.message || error.errMsg || '')}`;
    if (message.includes('not exist') || message.includes('DATABASE_COLLECTION_NOT_EXIST')) {
      await db.createCollection('brm_users');
      return;
    }
    throw error;
  }
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const profile = event.userProfile || {};

  if (!openid) {
    return {
      success: false,
      message: '未获取到用户身份'
    };
  }

  await ensureUsersCollection();

  const userColl = db.collection('brm_users');
  const now = Date.now();

  const existed = await userColl.where({ openid }).limit(1).get();

  if (existed.data.length) {
    const current = existed.data[0];
    const updateData = {
      updateTime: now
    };

    if (profile.nickName) {
      updateData.nickName = profile.nickName;
    }
    if (profile.avatarUrl) {
      updateData.avatarUrl = profile.avatarUrl;
    }

    await userColl.doc(current._id).update({ data: updateData });

    return {
      success: true,
      openid,
      user: {
        ...current,
        ...updateData
      }
    };
  }

  const user = {
    openid,
    nickName: profile.nickName || '微信用户',
    avatarUrl: profile.avatarUrl || '',
    gender: profile.gender || 0,
    gamesPlayed: 0,
    gamesWon: 0,
    totalScore: 0,
    createTime: now,
    updateTime: now
  };

  const created = await userColl.add({ data: user });

  return {
    success: true,
    openid,
    user: {
      ...user,
      _id: created._id
    }
  };
};
