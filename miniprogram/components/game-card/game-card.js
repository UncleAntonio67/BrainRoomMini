Component({
  properties: {
    title: {
      type: String,
      value: ''
    },
    desc: {
      type: String,
      value: ''
    },
    accent: {
      type: String,
      value: '#00ff88'
    }
  },
  methods: {
    onTap() {
      this.triggerEvent('tap');
    }
  }
});
