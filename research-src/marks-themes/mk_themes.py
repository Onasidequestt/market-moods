import json
F=[("cycle","Cycles and the pendulum","--c-ride"),("psych","The crowd's mood","--c-right"),("risk","Risk","--c-cut"),("know","What can't be known","--c-stk"),
   ("edge","Price, value and being different","--c-size"),("credit","Money and credit","--c-old"),("person","The person in the memos","--c-feel"),("world","The world outside","--c-world")]
T=[]
def t(id,fam,label,rx,say,*qs): T.append(dict(id=id,family=fam,label=label,rx=rx,say=say,quotes=[dict(letter=a,text=b) for a,b in qs]))
t("cycles","cycle","Everything moves in cycles",r"\bcycl(e|es|ical|icality)\b|boom[- ]and[- ]bust|boom/bust","Economies, profits, credit and markets rise and fall in turn. He treats that as close to a law, and treats forgetting it as the costliest error.",
  ("M20030701","Ignoring cycles and extrapolating trends is one of the most dangerous things an investor can do."),
  ("M20011120","Thus I like to say success carries within itself the seeds of failure, and failure the seeds of success."),
  ("M19981009","Every boom carries within itself the seeds of decline (just as every bust lays the groundwork for recovery)."),
  ("M20011120","In the end, trees don't grow to the sky, and few things go to zero."))
t("pendulum","cycle","The pendulum",r"pendulum|swings? (from|between|toward|back|to)\b|too far","Investor mood swings between too hopeful and too afraid and spends little time at the sensible middle.",
  ("M19910411","The mood swings of the securities markets resemble the movement of a pendulum."),
  ("M19910411","Although the midpoint of its arc best describes the location of the pendulum \"on average,\" it actually spends very little of its time there."),
  ("M19910411","But whenever the pendulum is near either extreme, it is inevitable that it will move back toward the midpoint sooner or later."))
t("where","cycle","Know where you stand",r"where we (are|stand)|tak(e|ing) the temperature|can prepare|calibrat|what's going on","He does not claim to know what comes next. He does insist on judging how heated or depressed the present is, and adjusting to it.",
  ("M20060327","We may never know where we're going, but we'd better have a good idea where we are."),
  ("M20120911","\"Move forward, but with caution\" -- that's my mantra today."),
  ("M20120110","But we cannot escape the responsibility for deciding whether to position our portfolios aggressively or defensively, and thus to decide what asset classes and tactics to emphasize."))
t("history","cycle","History rhymes",r"history (rhymes|repeats|shows|teaches|tells|doesn't)|financial history|rhyme|lessons? (of|from|learned)|memor(y|ies)|forg[eo]t|the past|deja vu|déjà vu|yet again|go again","The details change and the pattern does not. Much of what he writes is a reminder of the last time.",
  ("M19981009","Forget forecasting -- you'll be well ahead if you simply bear in mind the lessons of the past."),
  ("M20091110","Likewise, those who fail to learn from past bubbles are bound to suffer in the bursting of new ones."),
  ("M19961125","And few adages have been borne out as often as \"What the wise man does in the beginning, the fool does in the end.\""))
t("feargreed","psych","Fear and greed",r"\bgreed|\bfear(s|ful|ed)?\b|euphori|panic|fear of missing out|fomo","At any moment one of the two is in charge of the market, and prices follow it further than the facts do.",
  ("M19940217","It is often said that the market runs on fear and greed, but I believe it usually runs on fear or greed; that is, at most points in time, one or the other predominates."),
  ("M19910411","Investment markets make the same pendulum-like swing: - between euphoria and depression, - between celebrating positive developments and obsessing over negatives, and thus - between overpriced and underpriced."))
t("psychology","psych","Psychology moves prices",r"psycholog|emotion|sentiment|optimis|pessimis","In the short run prices are set by how people feel about the facts, and feelings move more than facts do.",
  ("M19961125","Cycles are the result of human behavior, herd instinct and the tendency to psychological excesses, and these things are unlikely to evaporate."),
  ("M20081015","Skepticism calls for pessimism when optimism is excessive."))
t("bubble","psych","Bubbles and manias",r"bubble|mania\b|manias|craze|tulip|south sea|nifty[- ]fifty|dot-?com","He has written through several: technology stocks in 2000, credit in 2007, and the question of whether today is another.",
  ("M20000102","In short, I find the evidence of an overheated, speculative market in technology, Internet and telecommunications stocks overwhelming, as are the similarities to past manias."),
  ("M20070716","A critical part of the bubble is the reinforcement you get for your optimistic view from those around you."))
t("different","psych","\"This time it's different\"",r"this time (it's|is) different|different this time|new paradigm|new era|too good to be true|silver bullet|free lunch","The belief that the old limits no longer apply shows up near every top. He treats it as a warning sign in itself.",
  ("M20170726","Everyone concludes \"this time it's different.\" No story is too good to be true."),
  ("M20001231","If it sounds too good to be true, it probably is."),
  ("M20010410","Even though people have always looked for the silver bullet, the easy answer and the free lunch, there is no such thing."))
t("skeptic","psych","Skepticism",r"skeptic|credul|gullib|disbelief|due diligence","Doubt when everyone believes, and belief when everyone doubts.",
  ("M20081015","Skepticism calls for pessimism when optimism is excessive."),
  ("M19970903","We think many \"investors\" have been buying with euphoria and belief rather than hesitance and skepticism."),
  ("M19961125","We detect the decline of skepticism and discipline and the aggressive extension of credit which regularly precede corrections."))
t("loss","risk","Risk is losing money",r"permanent loss|risk of loss|los(e|ing) (your |our |their |clients' |client |the )?money|loss of capital|possibility of loss|probability of loss|volatility","He rejects price swings as the definition of risk. What people fear is losing money for good.",
  ("M20060119","The problem with all of this, however, is that I just don't think volatility is the risk most investors care about."),
  ("M20140903","My presentation was built significantly around my conviction that risk can't be quantified a priori."),
  ("M20081217","The more your assets are prone to permanent loss, the less leverage you should employ."))
t("riskcontrol","risk","Avoid the losers first",r"risk control|control(ling)? (of )?risk|risk[- ]conscious|risk management|margin (of|for) (safety|error)|avoid(ing)? (the )?los(ers|ing|ses)|loser's game|winners will take care","Oaktree's first rule from its first memo: keep out the mistakes and the results follow.",
  ("M20001231","At Oaktree, we're guided more by one principle than any other: if we avoid the losers, the winners will take care of themselves."),
  ("M19950526","While we strive to be somewhat above average each year, our philosophy mandates that we put the greatest emphasis on trying to avoid losing our clients' money."),
  ("M19981009","We must always expect that something will go wrong and build in margin for error."),
  ("M20030701","\"Defensive investing\" sounds very erudite, but I can simplify it: Invest scared!"))
t("riskpay","risk","Get paid for the risk you take",r"risk premium|risk[- ]adjusted|risk/return|risk and return|risk[- ]return|compensat\w+ for (bearing |taking |the |incremental |that |this |its )*risk|return (for|per unit of) risk","Risk is not bad in itself. Taking it without enough extra return in prospect is.",
  ("M20020726","And in this climate, I'd rather bet on risk control than risk bearing as the route to superior results."),
  ("M19981009","Those who see high returns often mistake risk bearing for genius."))
t("aversion","risk","When nobody worries, worry",r"risk[- ]avers|risk aversion|risk[- ]toleran|risk[- ]seeking|no risk|risk is (low|gone|high)|complacen|carefree","Risk is highest when people feel safest, because that is when they pay up and stop asking questions.",
  ("M20090708","There are few things as risky as the widespread belief that there's no risk, because it's only when investors are suitably risk-averse that prospective returns will incorporate appropriate risk premiums."),
  ("M20001231","If you're worried, you'll tend to build in more margin for error."))
t("survive","risk","Survive the bad days",r"surviv|staying power|six-foot|low points|wiped out|forced (to sell|seller|sellers|selling|liquidation)|sell at the bottom","Being right on average is not enough if one bad stretch can force you out.",
  ("M20061207","It's not enough to be able to get through on average; you have to be able to survive life's low points."),
  ("M20011120","I often speak of the six-foot-tall man who drowned crossing the stream that was five feet deep on average."),
  ("M20001116","We call them forced sellers, and they provide our best bargains."))
t("forecast","know","Forecasts aren't worth much",r"forecast|predict|crystal ball|foresee","His oldest and most repeated position: few people can call the economy or the market, and fewer can do it twice.",
  ("M19930215","This tells me that attempts at market timing are a source of risk, not protection."),
  ("M20020531","Thus predictions are often close to right when nothing changes radically, which is the case most of the time, but they can't be counted on to foretell the important sea changes."),
  ("M19930215","Lastly, real \"sea changes\" are extremely difficult to foretell."))
t("dontknow","know","Nobody knows",r"don't know|can't know|nobody knows|no one knows|unknowable|uncertaint|unknown","He files himself in what he calls the \"I don't know\" school, and builds portfolios to match.",
  ("M20080919","Nobody knows the real significance of the recent events in the financial world, or what the future holds."),
  ("M20020531","On the other hand, I and most of the investors with whom I feel an affinity belong to the \"I don't know\" school."),
  ("M20120110","The main thing we can't do is see the future, and particularly the macro future."),
  ("M20011120","All of investing consists of dealing with the future, as I've written before, and the future is something we can't know much about."))
t("prob","know","Think in probabilities",r"probabilit|range of (possible )?(outcomes|possibilities)|distribution|\bodds\b|more things can happen","The future is a spread of things that might happen. A likely outcome is not a certain one.",
  ("M20091110","Following from the section above, the key is to view the future as a range of possibilities, not a reliable point estimate."),
  ("M19981009","If you are conscious of the difference between a likely outcome and a certain one, you may not want to bet the ranch."),
  ("M20140903","Unlikely things happen - and likely things fail to happen - all the time."))
t("luck","know","Luck and randomness",r"\bluck|random|alternative histories|right for the wrong reason|quality of a decision","A good result does not prove a good decision, and a bad result does not prove a bad one.",
  ("M20021111","A \"lucky idiot\" looks like a skilled investor."),
  ("M20200113","The best and most lasting thing I took away from Grayson's book - and the first thing I remember learning in college - was the observation that you can't tell the quality of a decision from the outcome."),
  ("M20030701","Don't take credit for things that go right for the wrong reason."))
t("humility","know","Humility",r"humility|humble|overconfiden|hubris|i (could|may|might) be wrong|i don't claim|(i'm|i am) not an? (economist|expert)|i'm no expert","He says where his knowledge stops, often in the first paragraph.",
  ("M20020531","I think humility is essential, especially concerning the ability to know the future."),
  ("M20170110","I always point out that I'm not an economist or Fed watcher."),
  ("M20000501","I've learned the hard way that it's not easy to be right about the future, as I've been complaining about market excesses for far too long."))
t("contrarian","edge","Don't follow the crowd",r"contrarian|the crowd|the herd|consensus|conventional wisdom|unconventional|popularity|everyone (knows|believes|agrees|thinks)","What everyone already believes is already in the price. The gains are where few are looking.",
  ("M19940124","Investing is a popularity contest, and the most dangerous thing is to buy something at the peak of its popularity."),
  ("M20030701","But bear in mind that the most profitable investments are unconventional, and maintaining unconventional positions can be lonely."),
  ("M19930215","Being \"right\" doesn't lead to superior performance if the consensus forecast is also right."))
t("better","edge","Different and better",r"second[- ]level|different and better|superior (insight|investors?|judgment|skill|results|returns|performance)|above[- ]average|outperform","Doing what others do gets what others get. To do better you must think differently and also be right.",
  ("M20060907","As I mentioned above, you can't do the same things others do and expect to outperform."),
  ("M20220726","The basic idea behind second-level thinking is easily summarized: In order to outperform, your thinking has to be different and better."),
  ("M20140408","And in the course of trying to be different and better, they have to bear the risk of being different and worse."),
  ("M20090109","In my view, superior investors are the ones who make more money in the good times than they give back in the bad."))
t("efficient","edge","Markets are hard to beat",r"efficien|\balpha\b","He takes market efficiency seriously, and looks for the corners where it is weakest.",
  ("M19940217","Investments which will make you a great deal of money when things go well but not lose you a lot when things go poorly are very rare, and their existence must presuppose extremely inefficient markets."),
  ("M20010711","Alpha is what's lacking when a market is efficient."),
  ("M20010410","It's not easy to get above-market returns."))
t("pricevalue","edge","What you pay matters most",r"intrinsic value|price (and|versus|vs\.?|relative to|to) value|(under|over)(priced|valued|pay|paid)|what you pay|price paid|too high a price|fairly priced|bargain","No asset is good or bad apart from its price.",
  ("M20030701","It has been demonstrated time and time again that no asset is so good that it can't become a bad investment if bought at too high a price."),
  ("M20030701","And there are few assets so bad that they can't be a good investment when bought cheap enough."),
  ("M20020531","Investment success doesn't come primarily from \"buying good things,\" but rather from \"buying things well\" (and the difference isn't just grammatical)."),
  ("M20021111","In my opinion, superior returns come most dependably from buying things for less than they're worth and benefiting from the movement of price from discount to fair value."))
t("patience","edge","Patience",r"patien|wait(ing)? for|long run|time horizon|too early|too soon|ahead of (my|our|your) time|hold(ing)? on|sit(ting)? tight","Being right early feels the same as being wrong, sometimes for years.",
  ("M20030701","The most important thing is patient opportunism."),
  ("M20011120","And for a long time, another of my old standards was proved true: \"being too far ahead of your time is indistinguishable from being wrong.\""),
  ("M20010410","Your time frame does a lot to determine what fluctuations you can survive."))
t("stance","edge","Aggressive or defensive",r"aggressive(ly|ness)?|defensive(ly|ness)?|\bcautio(n|us|usly)\b|offense","The main decision is how much risk to carry now, given how others are behaving.",
  ("M20011004","Most are always aggressive or always defensive."),
  ("M20120110","Thus I think it's time to balance defense and offense, and to move forward, albeit with caution."),
  ("M20110525","Those of us who calibrate our behavior based on what others are doing should increase watchfulness and, as Buffett suggests, apply rising amounts of prudence."))
t("leverage","credit","Leverage cuts both ways",r"leverag|borrowed money|margin call","Borrowing makes gains and losses bigger. It does not make an investment better.",
  ("M20071217","Leverage magnifies outcomes but doesn't add value."),
  ("M20070730","They learned the hard way that leverage magnifies losses as well as gains."),
  ("M19940411","Volatility + leverage = dynamite."))
t("creditcycle","credit","The credit cycle",r"credit (cycle|window|crunch|crisis|markets?)|capital markets?|lending standards|covenant|easy money|race to the bottom|too much money","How freely money is lent swings harder than the economy does, and sets up both the excess and the bargains.",
  ("M19981009","The swings of the credit cycle can overwhelm all other factors."),
  ("M19981009","Look around the next time there's a crisis; you'll probably find a lender."),
  ("M20040720","The behavior of the capital markets is a great indicator of where we stand in terms of psychology and a great contributor to the supply of investment bargains."),
  ("M19961125","There's too much money chasing too few deals."))
t("distress","credit","Trouble is where the bargains are",r"distress|default|bankrupt","His career is in the debt of companies others have given up on.",
  ("M20030701","For example, one of the best reasons for the profitability of distressed debt over the years is that there's no such thing as a distressed company everybody loves."),
  ("M19970903","We think no asset is so bad that there's not a price at which it's attractive for purchase, and no asset is so good that it can't be overpriced."))
t("liquidity","credit","Liquidity comes and goes",r"liquidity|illiquid","The ability to sell is there when you don't need it and missing when you do.",
  ("M20020531","And remember that it's possible for you to be forced to sell at the bottom - by emotions, competitive pressure or the need for liquidity - turning temporary volatility (the theoretical definition of risk) into very real permanent loss."),
  ("M19940411","One characteristic of many inefficient markets is some measure of illiquidity."))
t("rates","credit","Interest rates and the Fed",r"interest rates?|the fed\b|federal reserve|central bank","A growing subject after 2008, and the centre of his \"sea change\" memos of 2022 and 2023.",
  ("M20040507","Today's low rates encourage growth and borrowing."),
  ("M20170110","I always point out that I'm not an economist or Fed watcher."))
t("incentives","credit","Fees and incentives",r"incentive|\bfees?\b|carried interest|heads we win","He looks at who gets paid, and for what, before he looks at the promise.",
  ("M20090708","Instead of alignment, then, incentive compensation must be viewed largely as a \"heads we win; tails you lose\" arrangement."),
  ("M19940411","Thus managers should be entrusted with incentive fee arrangements only if they can truly be counted on to add significant value which is"))
t("buffett","person","Buffett and Munger",r"buffett|munger|berkshire","The people he quotes most. He often gives Buffett the last word.",
  ("M20261111","I'm always happy to give Warren the last word."),
  ("M20030905","Buffett's approach, like that of Williams, rewards patience, selectivity and a superior understanding of the underlying process."))
t("teachers","person","Teachers and borrowed lines",r"galbraith|keynes|graham|taleb|bernstein|klarman|ellis|templeton|twain|yogi|santayana","Galbraith, Bernstein, Ellis, Taleb, Twain and Yogi Berra turn up again and again, always credited.",
  ("M20230912","Ellis's article \"The Loser's Game\" (The Financial Analysts Journal, July/August 1975) was truly seminal in my development as an investor."),
  ("M19930215","I agree with John Kenneth Galbraith."),
  ("M19981009","I've previously recommended John Kenneth Galbraith's excellent little book, A Short History of Financial Euphoria."))
t("games","person","Sports and games",r"baseball|tennis|football|basketball|\bgolf|poker|backgammon|gambl|casino|\bdice\b","Tennis, baseball, poker and backgammon carry a good deal of his teaching about odds and skill.",
  ("M20030905","But the tennis the rest of us play is a \"loser's game,\" with the match going to the player who hits the fewest losers."),
  ("M19930215","In poker, \"scared money never wins.\""))
t("family","person","Family",r"my (father|mother|dad|mom|son|wife|daughter|parents|kids|grandchildren|grandson|granddaughter)|andrew","His parents' sayings, and later long exchanges with his son Andrew, are part of the memos.",
  ("M19981009","When I was a kid, my dad used to joke about the habitual gambler who finally heard about a race with only one horse in it."),
  ("M20060712","You pay your money and you take your pick, as my mother used to say."))
t("experience","person","Learning the hard way",r"in my experience|my experience|experience is what|i (was|have been) wrong|my mistake|i missed|i failed|i should have|i underestimated|learned the hard way|i've learned|i learned|taught me","He writes about what he got wrong and what it taught him.",
  ("M20061207","Experience is what you got when you didn't get what you wanted."),
  ("M20090109","I missed the fact that it was different not only in degree, but also in kind."))
t("simple","person","Common sense, not easy",r"common sense|not easy|isn't easy|supposed to be easy|simple but|simplest|adage|old saw|old saying|as the saying","He prefers old sayings to formulas, and says plainly that none of it is easy to do.",
  ("M19970903","We feel the simplest adages remain the best, and few are better than \"what the wise man does in the beginning, the fool does in the end.\""),
  ("M20090708","I've often argued that the key to successful investing lies in subjective judgments made by experienced, insightful professionals, not machinable processes, decision rules and algorithms."))
t("politics","world","Politics, taxes and deficits",r"politic|congress|election|\btax(es|ation)?\b|deficit|tariff","A larger subject since 2010, usually framed as economics that politics cannot repeal.",
  ("M20160817","But we generally pull together to work for the collective good when the incentives are aligned properly."),
  ("M20011004","Deficits put more money into the economy than they take out in taxes."))
t("inflation","world","Inflation",r"inflation","Mostly in the background until 2021.",
  ("M20160526","Inflation is a mysterious (and, I think, largely psychological) phenomenon."),
  ("M20190726","While some inflation is a good thing, too much isn't."))
t("tech","world","New technology",r"internet|technolog|\bAI\b|artificial intelligence|crypto|bitcoin","From the internet in 1999 to artificial intelligence now, he asks the same question: what is already in the price?",
  ("M20000102","In a striking parallel, the Internet-commerce revolution is also changing lives."),
  ("M20261111","Should we invest in artificial intelligence, and can we do so intelligently?"))
def addq(id,letter,text): [x for x in T if x["id"]==id][0]["quotes"].append(dict(letter=letter,text=text))
addq("stance","M20070910","When others are aggressive, we should be worried, but when others are worried, we can be confident.")
addq("skeptic","M20091110","But it also calls for optimism when pessimism is excessive.")
addq("simple","M20170726","As I tell it, after ten years without a single response, that one made my memo writing an overnight success.")
json.dump(dict(families=[dict(id=a,label=b,color=c) for a,b,c in F],themes=T),open("themes.json","w"),ensure_ascii=False,indent=1)
print(len(T))
