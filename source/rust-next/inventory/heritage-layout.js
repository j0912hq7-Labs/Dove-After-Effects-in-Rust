    // Older projects and isolated hosts can reconstruct the exact normalized
    // masks locally. A fresh Rust plan is used only for the same id and seed.
    function layout(id,p,plan) {
        var n=p.facetCount,seed=p.facetSeed,state=seed,cells=[],sites=[],i,j,poly;
        if (Math.floor(n)!==n || n<2 || n>100 || Math.floor(seed)!==seed || seed<1 || seed>99999)
            throw Error('分块参数超出范围。');
        function valid() {
            if (!plan || plan.id!==id || plan.count!==n || plan.seed!==seed || !plan.cells || plan.cells.length!==n) return false;
            var i,j,c,point,last,sum=0,area;
            for (i=0;i<n;i++) {
                c=plan.cells[i];
                if (!c || c.length<3 || c.length>n+4) return false;
                last=c[c.length-1]; area=0;
                if (!last) return false;
                for (j=0;j<c.length;j++) {
                    point=c[j];
                    if (!point || point.length!==2 || typeof point[0]!=='number' || typeof point[1]!=='number' ||
                        !(point[0]>=0 && point[0]<=1 && point[1]>=0 && point[1]<=1)) return false;
                    area+=last[0]*point[1]-last[1]*point[0];
                    last=point;
                }
                if (!(area>0)) return false;
                sum+=area;
            }
            return Math.abs(sum-2)<0.0001;
        }
        if (valid()) return {cells:plan.cells,source:'rust'};
        function next() { state=(state*1664525+1013904223)>>>0;return state/4294967296; }
        function rect(x,y,w,h) {return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];}
        function clip(vertices,a,b) {
            var dx=b[0]-a[0],dy=b[1]-a[1],x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
            var prev=vertices[vertices.length-1],u=(prev[0]-x)*dx+(prev[1]-y)*dy,v;
            var out=[],s,j,point;
            for (j=0;j<vertices.length;j++) {
                point=vertices[j];
                v=(point[0]-x)*dx+(point[1]-y)*dy;
                if ((u<=0)!==(v<=0)) {
                    s=u/(u-v);
                    out.push([prev[0]+s*(point[0]-prev[0]),prev[1]+s*(point[1]-prev[1])]);
                }
                if (v<=0) out.push(point);
                prev=point; u=v;
            }
            return out;
        }
        if (id==='quadtree-mosaic') {
            var boxes=[[0,0,1,1]],best,weight,key,r,x,y,w,h,a,b;
            while (boxes.length<n) {
                best=0;weight=0;
                for (i=0;i<boxes.length;i++) {
                    key=boxes[i][2]*boxes[i][3]*(0.65+next());
                    if (key>weight) {best=i;weight=key;}
                }
                r=boxes.splice(best,1)[0];x=r[0];y=r[1];w=r[2];h=r[3];a=w/2;b=h/2;
                if (n-boxes.length>=4) boxes.push([x,y,a,b],[x+a,y,a,b],[x,y+b,a,b],[x+a,y+b,a,b]);
                else if (w>h || (w===h && next()>0.5)) boxes.push([x,y,a,h],[x+a,y,a,h]);
                else boxes.push([x,y,w,b],[x,y+b,w,b]);
            }
            for (i=0;i<n;i++) cells.push(rect.apply(null,boxes[i]));
        } else {
            var cols=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols),row,inRow;
            for (i=0;i<n;i++) {
                row=Math.floor(i/cols);inRow=Math.min(cols,n-row*cols);
                sites.push([(i%cols+0.15+0.7*next())/inRow,(row+0.15+0.7*next())/rows]);
            }
            for (i=0;i<n;i++) {
                poly=rect(0,0,1,1);
                for (j=0;j<n;j++) if (j!==i) poly=clip(poly,sites[i],sites[j]);
                cells.push(poly);
            }
        }
        for (i=0;i<n;i++) for (j=0;j<cells[i].length;j++) {
            cells[i][j][0]=Math.round(cells[i][j][0]*1000000)/1000000;
            cells[i][j][1]=Math.round(cells[i][j][1]*1000000)/1000000;
        }
        return {cells:cells,source:'compat'};
    }
