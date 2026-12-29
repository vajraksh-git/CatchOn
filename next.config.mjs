export default {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{source:'/:path*',headers:[
      {key:'X-Frame-Options',value:'DENY'},
      {key:'Referrer-Policy',value:'same-origin'},
      {key:'Permissions-Policy',value:'camera=(self), microphone=(self)'},
      {key:'X-Content-Type-Options',value:'nosniff'}
    ]}]
  }
}
