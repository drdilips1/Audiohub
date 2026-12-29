// Famous book lists, shipped inside the app (no network to open one): "Title|Author|Year" per line.
// ranked: the list's own order is a ranking (else it's A–Z or by year). Prize lists are newest first;
// their year is the award's. Covers, stars and formats load later, only for the books on screen.
const L = (s) => s.trim().split('\n').map((x) => x.trim()).filter(Boolean);

export const LISTS = [
  {
    id: 'time100',
    from: 'TIME',
    title: '100 Best Novels',
    note: 'TIME critics’ 100 best English-language novels since 1923 · A–Z, unranked',
    kind: 'fiction',
    hue: 0,
    items: L(`
The Adventures of Augie March|Saul Bellow|1953
All the King's Men|Robert Penn Warren|1946
American Pastoral|Philip Roth|1997
An American Tragedy|Theodore Dreiser|1925
Animal Farm|George Orwell|1945
Appointment in Samarra|John O'Hara|1934
Are You There God? It's Me, Margaret|Judy Blume|1970
The Assistant|Bernard Malamud|1957
At Swim-Two-Birds|Flann O'Brien|1939
Atonement|Ian McEwan|2001
Beloved|Toni Morrison|1987
The Berlin Stories|Christopher Isherwood|1946
The Big Sleep|Raymond Chandler|1939
The Blind Assassin|Margaret Atwood|2000
Blood Meridian|Cormac McCarthy|1985
Brideshead Revisited|Evelyn Waugh|1945
The Bridge of San Luis Rey|Thornton Wilder|1927
Call It Sleep|Henry Roth|1934
Catch-22|Joseph Heller|1961
The Catcher in the Rye|J.D. Salinger|1951
A Clockwork Orange|Anthony Burgess|1962
The Confessions of Nat Turner|William Styron|1967
The Corrections|Jonathan Franzen|2001
The Crying of Lot 49|Thomas Pynchon|1966
A Dance to the Music of Time|Anthony Powell|1951
The Day of the Locust|Nathanael West|1939
Death Comes for the Archbishop|Willa Cather|1927
A Death in the Family|James Agee|1957
The Death of the Heart|Elizabeth Bowen|1938
Deliverance|James Dickey|1970
Dog Soldiers|Robert Stone|1974
Falconer|John Cheever|1977
The French Lieutenant's Woman|John Fowles|1969
The Golden Notebook|Doris Lessing|1962
Go Tell It on the Mountain|James Baldwin|1953
Gone with the Wind|Margaret Mitchell|1936
The Grapes of Wrath|John Steinbeck|1939
Gravity's Rainbow|Thomas Pynchon|1973
The Great Gatsby|F. Scott Fitzgerald|1925
A Handful of Dust|Evelyn Waugh|1934
The Heart Is a Lonely Hunter|Carson McCullers|1940
The Heart of the Matter|Graham Greene|1948
Herzog|Saul Bellow|1964
Housekeeping|Marilynne Robinson|1981
A House for Mr. Biswas|V.S. Naipaul|1961
I, Claudius|Robert Graves|1934
Infinite Jest|David Foster Wallace|1996
Invisible Man|Ralph Ellison|1952
Light in August|William Faulkner|1932
The Lion, the Witch and the Wardrobe|C.S. Lewis|1950
Lolita|Vladimir Nabokov|1955
Lord of the Flies|William Golding|1954
The Lord of the Rings|J.R.R. Tolkien|1954
Loving|Henry Green|1945
Lucky Jim|Kingsley Amis|1954
The Man Who Loved Children|Christina Stead|1940
Midnight's Children|Salman Rushdie|1981
Money|Martin Amis|1984
The Moviegoer|Walker Percy|1961
Mrs. Dalloway|Virginia Woolf|1925
Naked Lunch|William S. Burroughs|1959
Native Son|Richard Wright|1940
Neuromancer|William Gibson|1984
Never Let Me Go|Kazuo Ishiguro|2005
1984|George Orwell|1949
On the Road|Jack Kerouac|1957
One Flew Over the Cuckoo's Nest|Ken Kesey|1962
The Painted Bird|Jerzy Kosinski|1965
Pale Fire|Vladimir Nabokov|1962
A Passage to India|E.M. Forster|1924
Play It as It Lays|Joan Didion|1970
Portnoy's Complaint|Philip Roth|1969
Possession|A.S. Byatt|1990
The Power and the Glory|Graham Greene|1940
The Prime of Miss Jean Brodie|Muriel Spark|1961
Rabbit, Run|John Updike|1960
Ragtime|E.L. Doctorow|1975
The Recognitions|William Gaddis|1955
Red Harvest|Dashiell Hammett|1929
Revolutionary Road|Richard Yates|1961
The Sheltering Sky|Paul Bowles|1949
Slaughterhouse-Five|Kurt Vonnegut|1969
Snow Crash|Neal Stephenson|1992
The Sot-Weed Factor|John Barth|1960
The Sound and the Fury|William Faulkner|1929
The Sportswriter|Richard Ford|1986
The Spy Who Came in from the Cold|John le Carré|1963
The Sun Also Rises|Ernest Hemingway|1926
Their Eyes Were Watching God|Zora Neale Hurston|1937
Things Fall Apart|Chinua Achebe|1958
To Kill a Mockingbird|Harper Lee|1960
To the Lighthouse|Virginia Woolf|1927
Tropic of Cancer|Henry Miller|1934
Ubik|Philip K. Dick|1969
Under the Net|Iris Murdoch|1954
Under the Volcano|Malcolm Lowry|1947
Watchmen|Alan Moore|1986
White Noise|Don DeLillo|1985
White Teeth|Zadie Smith|2000
Wide Sargasso Sea|Jean Rhys|1966
`),
  },
  {
    id: 'time-nonfiction',
    from: 'TIME',
    title: '100 Best Nonfiction',
    note: 'The All-TIME 100 nonfiction books (2011), chosen by TIME’s critics · A–Z, unranked',
    kind: 'nonfiction',
    hue: 30,
    items: L(`
Against Interpretation|Susan Sontag|1966
Alcoholics Anonymous: The Big Book|Bill Wilson|1939
All the President's Men|Carl Bernstein|1974
The American Cinema|Andrew Sarris|1968
The American Way of Death|Jessica Mitford|1963
And the Band Played On|Randy Shilts|1987
Animal Liberation|Peter Singer|1975
The Autobiography of Alice B. Toklas|Gertrude Stein|1933
The Autobiography of Malcolm X|Malcolm X|1965
Ball Four|Jim Bouton|1970
The Beauty Myth|Naomi Wolf|1991
The Best and the Brightest|David Halberstam|1972
Black Boy|Richard Wright|1945
A Brief History of Time|Stephen Hawking|1988
Bury My Heart at Wounded Knee|Dee Brown|1970
Capitalism and Freedom|Milton Friedman|1962
Carry Me Home|Diane McWhorter|2001
A Child of the Century|Ben Hecht|1954
The Civil War: A Narrative|Shelby Foote|1958
The Clash of Civilizations|Samuel P. Huntington|1996
The Closing of the American Mind|Allan Bloom|1987
Coming of Age in Samoa|Margaret Mead|1928
The Common Sense Book of Baby and Child Care|Benjamin Spock|1946
The Conscience of a Conservative|Barry Goldwater|1960
The Death and Life of Great American Cities|Jane Jacobs|1961
Dispatches|Michael Herr|1977
The Double Helix|James D. Watson|1968
Dreams from My Father|Barack Obama|1995
The Electric Kool-Aid Acid Test|Tom Wolfe|1968
The Elements of Style|William Strunk Jr.|1918
The Emperor of All Maladies|Siddhartha Mukherjee|2010
The End of History and the Last Man|Francis Fukuyama|1992
The Executioner's Song|Norman Mailer|1979
Fast Food Nation|Eric Schlosser|2001
The Fatal Shore|Robert Hughes|1986
The Feminine Mystique|Betty Friedan|1963
The General Theory of Employment, Interest and Money|John Maynard Keynes|1936
The Gnostic Gospels|Elaine Pagels|1979
God and Man at Yale|William F. Buckley Jr.|1951
The Great War and Modern Memory|Paul Fussell|1975
Guns, Germs, and Steel|Jared Diamond|1997
Gödel, Escher, Bach|Douglas Hofstadter|1979
A Heartbreaking Work of Staggering Genius|Dave Eggers|2000
The Hero with a Thousand Faces|Joseph Campbell|1949
Hiroshima|John Hersey|1946
Homage to Catalonia|George Orwell|1938
How to Cook a Wolf|M.F.K. Fisher|1942
How to Win Friends and Influence People|Dale Carnegie|1936
I Know Why the Caged Bird Sings|Maya Angelou|1969
Imagined Communities|Benedict Anderson|1983
In Cold Blood|Truman Capote|1966
The Joy of Sex|Alex Comfort|1972
The Last Lion|William Manchester|1983
Let Us Now Praise Famous Men|James Agee|1941
The Lives of a Cell|Lewis Thomas|1974
The Looming Tower|Lawrence Wright|2006
The Making of the President 1960|Theodore H. White|1961
Manchild in the Promised Land|Claude Brown|1965
Mastering the Art of French Cooking|Julia Child|1961
Maus|Art Spiegelman|1986
A Moveable Feast|Ernest Hemingway|1964
Mystery Train|Greil Marcus|1975
The Naked Ape|Desmond Morris|1967
The Nature and Destiny of Man|Reinhold Niebuhr|1941
Nickel and Dimed|Barbara Ehrenreich|2001
No Logo|Naomi Klein|1999
Notes of a Native Son|James Baldwin|1955
The Omnivore's Dilemma|Michael Pollan|2006
On Human Nature|Edward O. Wilson|1978
On Writing|Stephen King|2000
Orientalism|Edward W. Said|1978
The Origins of Totalitarianism|Hannah Arendt|1951
The Other America|Michael Harrington|1962
Our Bodies, Ourselves|Boston Women's Health Book Collective|1971
Out of Africa|Isak Dinesen|1937
The Paranoid Style in American Politics|Richard Hofstadter|1965
A People's History of the United States|Howard Zinn|1980
The Power Broker|Robert A. Caro|1974
The Rise and Fall of the Third Reich|William L. Shirer|1960
A Room of One's Own|Virginia Woolf|1929
The Selfish Gene|Richard Dawkins|1976
Sexual Behavior in the Human Male|Alfred Kinsey|1948
Silent Spring|Rachel Carson|1962
Slouching Towards Bethlehem|Joan Didion|1968
Speak, Memory|Vladimir Nabokov|1951
The Story of Art|E.H. Gombrich|1950
The Structure of Scientific Revolutions|Thomas S. Kuhn|1962
A Supposedly Fun Thing I'll Never Do Again|David Foster Wallace|1997
The Sweet Science|A.J. Liebling|1956
Syntactic Structures|Noam Chomsky|1957
A Theory of Justice|John Rawls|1971
Understanding Media|Marshall McLuhan|1964
Unsafe at Any Speed|Ralph Nader|1965
A Walk in the Woods|Bill Bryson|1998
What Color Is Your Parachute?|Richard N. Bolles|1970
What It Takes|Richard Ben Cramer|1992
Why We Can't Wait|Martin Luther King Jr.|1964
Within the Context of No Context|George W.S. Trow|1981
Working|Studs Terkel|1974
Zen and the Art of Motorcycle Maintenance|Robert M. Pirsig|1974
`),
  },
  {
    id: 'time-must-2026',
    from: 'TIME',
    title: '100 Must-Read Books of 2026',
    note: 'TIME’s 100 must-read books of 2026 · A–Z · the first 50 of the 100 so far',
    kind: 'year',
    hue: 40,
    items: L(`
America, A Love Story|Camille T. Dungy|2026
American Hagwon|Min Jin Lee|2026
American Han|Lisa Lee|2026
American Scoundrel|Kai Bird|2026
Backtalker|Kimberlé Williams Crenshaw|2026
Brawler|Lauren Groff|2026
The Calamity Club|Kathryn Stockett|2026
The Castle|Jon Ronson|2026
Catch the Devil|Pamela Colloff|2026
Cool Machine|Colson Whitehead|2026
Crossing the Wine-Dark Sea|Emily Wilson|2026
Days of Love and Rage|Anand Gopal|2026
Dèy|Edwidge Danticat|2026
The Disappearers|Marlon James|2026
Dispatches from Rural America|Wendell Berry|2026
Eating Ashes|Brenda Navarro|2026
Etna|Paul Yoon|2026
Exit Party|Emily St. John Mandel|2026
Fallow|Sarah Anderson|2026
Famesick|Lena Dunham|2026
Fear and Fury|Heather Ann Thompson|2026
The Fine Art of Lying|Alexandra Andrews|2026
Freely Frayed|Don Mee Choi|2026
Fruit Fly|Josh Silver|2026
Go Gentle|Maria Semple|2026
Good People|Patmeena Sabit|2026
Half His Age|Jennette McCurdy|2026
Horses|Jake Skeets|2026
How to Look Away|Daniel Peña|2026
How to Rule the World|Theo Baker|2026
Hunger and Thirst|Claire Fuller|2026
A Hymn to Life|Gisèle Pelicot|2026
I Choose My Beginning|Nadia Murad|2026
In the Days of My Youth I Was Told What It Means to Be a Man|Tom Junod|2026
It Will Come Back to You|Sigrid Nunez|2026
John of John|Douglas Stuart|2026
Keeper of My Kin|Ada Ferrer|2026
Kin|Tayari Jones|2026
Land|Maggie O'Farrell|2026
Last Night in Brooklyn|Xochitl Gonzalez|2026
Let the Poets Govern|Camonghne Felix|2026
Life of M|Rachel Cusk|2026
London Falling|Patrick Radden Keefe|2026
Lost Lambs|Madeline Cash|2026
Luna, Phoenix, Queen|Julie Orringer|2026
May We Feed the King|Rebecca Perry|2026
Mazywood|Tananarive Due|2026
Men Like Ours|Bindu Bansinath|2026
Mother Tongue|Sara Nović|2026
Murder Bimbo|Rebecca Novack|2026
`),
  },
  {
    id: 'time-must-2025',
    from: 'TIME',
    title: '100 Must-Read Books of 2025',
    note: 'TIME’s 100 must-read books of 2025 · A–Z · the first 50 of the 100 so far',
    kind: 'year',
    hue: 55,
    items: L(`
All That We See or Seem|Ken Liu|2025
All the Way to the River|Elizabeth Gilbert|2025
The Antidote|Karen Russell|2025
Atmosphere|Taylor Jenkins Reid|2025
Audition|Katie Kitamura|2025
Bad Bad Girl|Gish Jen|2025
Baldwin|Nicholas Boggs|2025
Black in Blues|Imani Perry|2025
Boleyn Traitor|Philippa Gregory|2025
Book of Lives|Margaret Atwood|2025
The Book of Records|Madeleine Thien|2025
Bread of Angels|Patti Smith|2025
The Buffalo Hunter Hunter|Stephen Graham Jones|2025
Careless People|Sarah Wynn-Williams|2025
The Catch|Yrsa Daley-Ward|2025
Claire McCardell|Elizabeth Evitts Dickinson|2025
The Colonel and the King|Peter Guralnick|2025
Crush|Ada Calhoun|2025
Cursed Daughters|Oyinkan Braithwaite|2025
Dead and Alive|Zadie Smith|2025
Dead Money|Jakob Kerr|2025
Death of the Author|Nnedi Okorafor|2025
The Dream Hotel|Laila Lalami|2025
The Dry Season|Melissa Febos|2025
The Edge of Water|Olufunke Grace Bankole|2025
The Emperor of Gladness|Ocean Vuong|2025
Flashlight|Susan Choi|2025
A Flower Traveled in My Blood|Haley Cohen Gilliland|2025
Forest Euphoria|Patricia Ononiwu Kaishian|2025
Gemini|Jeffrey Kluger|2025
Gingko Season|Naomi Xu Elegant|2025
Girl on Girl|Sophie Gilbert|2025
Good Dirt|Charmaine Wilkerson|2025
Good Girl|Aria Aber|2025
Great Black Hope|Rob Franklin|2025
A Guardian and a Thief|Megha Majumdar|2025
Gwyneth|Amy Odell|2025
Heart the Lover|Lily King|2025
Hostage|Eli Sharabi|2025
The Hounding|Xenobe Purvis|2025
The Idea of an Entire Life|Billy-Ray Belcourt|2025
I'll Tell You When I'm Home|Hala Alyan|2025
Is a River Alive?|Robert Macfarlane|2025
Isola|Allegra Goodman|2025
I Want to Burn This Place Down|Maris Kreizman|2025
Joyride|Susan Orlean|2025
Katabasis|R. F. Kuang|2025
King of Ashes|S. A. Cosby|2025
A Language of Limbs|Dylin Hardcastle|2025
The Loneliness of Sonia and Sunny|Kiran Desai|2025
`),
  },
  {
    id: 'time-mystery',
    from: 'TIME',
    title: '100 Best Mysteries & Thrillers',
    note: 'TIME’s 100 best mystery and thriller books of all time (2023) · oldest first · 92 of the 100 so far',
    kind: 'genre',
    genre: 'mystery',
    hue: 350,
    items: L(`
The Woman in White|Wilkie Collins|1859
Crime and Punishment|Fyodor Dostoevsky|1866
The Leavenworth Case|Anna Katharine Green|1878
The Turn of the Screw|Henry James|1898
The Hound of the Baskervilles|Arthur Conan Doyle|1902
The Murder of Roger Ackroyd|Agatha Christie|1926
The Black Dudley Murder|Margery Allingham|1929
The Maltese Falcon|Dashiell Hammett|1930
The Conjure-Man Dies|Rudolph Fisher|1932
A Man Lay Dead|Ngaio Marsh|1934
Gaudy Night|Dorothy L. Sayers|1935
The Three Coffins|John Dickson Carr|1935
Rebecca|Daphne du Maurier|1938
The Mask of Dimitrios|Eric Ambler|1939
Double Indemnity|James M. Cain|1943
If He Hollers Let Him Go|Chester Himes|1945
The Honjin Murders|Seishi Yokomizo|1946
In a Lonely Place|Dorothy B. Hughes|1947
The Daughter of Time|Josephine Tey|1951
Beat Not the Bones|Charlotte Jay|1952
Casino Royale|Ian Fleming|1953
A Kiss Before Dying|Ira Levin|1953
The Long Goodbye|Raymond Chandler|1953
Beast in View|Margaret Millar|1955
The Quiet American|Graham Greene|1955
The Talented Mr. Ripley|Patricia Highsmith|1955
We Have Always Lived in the Castle|Shirley Jackson|1962
The Spy Who Came in from the Cold|John le Carré|1963
Where Are the Children?|Mary Higgins Clark|1975
The Shining|Stephen King|1977
The Last Good Kiss|James Crumley|1978
The Name of the Rose|Umberto Eco|1980
The Hunt for Red October|Tom Clancy|1984
A Dark-Adapted Eye|Ruth Rendell|1986
The Decagon House Murders|Yukito Ayatsuji|1987
The Silence of the Lambs|Thomas Harris|1988
Devil in a Blue Dress|Walter Mosley|1990
Mean Spirit|Linda Hogan|1990
Postmortem|Patricia Cornwell|1990
Faceless Killers|Henning Mankell|1991
Dead Time|Eleanor Taylor Bland|1992
The Secret History|Donna Tartt|1992
Smilla's Sense of Snow|Peter Høeg|1992
When Death Comes Stealing|Valerie Wilson Wesley|1994
Fade Away|Harlan Coben|1996
Killing Floor|Lee Child|1997
Lady Joker|Kaoru Takamura|1997
Morituri|Yasmina Khadra|1997
Out|Natsuo Kirino|1997
Inner City Blues|Paula L. Woods|1999
A Place of Execution|Val McDermid|1999
Those Bones Are Not My Child|Toni Cade Bambara|1999
Blanche Passes Go|Barbara Neely|2000
Death of a Red Heroine|Qiu Xiaolong|2000
The Redbreast|Jo Nesbø|2000
The Shadow of the Wind|Carlos Ruiz Zafón|2001
Mystic River|Dennis Lehane|2001
Fingersmith|Sarah Waters|2002
The Emperor of Ocean Park|Stephen L. Carter|2002
The Ice Princess|Camilla Läckberg|2003
Case Histories|Kate Atkinson|2004
The Girl with the Dragon Tattoo|Stieg Larsson|2005
The Lincoln Lawyer|Michael Connelly|2005
The Devotion of Suspect X|Keigo Higashino|2005
Snakeskin Shamisen|Naomi Hirahara|2006
The Yiddish Policemen's Union|Michael Chabon|2007
Wife of the Gods|Kwei Quartey|2009
Drive Your Plow Over the Bones of the Dead|Olga Tokarczuk|2009
Faithful Place|Tana French|2010
The Sound of Things Falling|Juan Gabriel Vásquez|2011
Gone Girl|Gillian Flynn|2012
The Round House|Louise Erdrich|2012
Six Four|Hideo Yokoyama|2012
Ordinary Grace|William Kent Krueger|2013
Everything I Never Told You|Celeste Ng|2014
Big Little Lies|Liane Moriarty|2014
Land of Shadows|Rachel Howzell Hall|2014
The Sympathizer|Viet Thanh Nguyen|2015
Hollywood Homicide|Kellye Garrett|2017
My Sister, the Serial Killer|Oyinkan Braithwaite|2018
The Widows of Malabar Hill|Sujata Massey|2018
The Plotters|Un-su Kim|2019
The Turn of the Key|Ruth Ware|2019
Your House Will Pay|Steph Cha|2019
The Other Americans|Laila Lalami|2019
The Need|Helen Phillips|2019
Miracle Creek|Angie Kim|2019
Djinn Patrol on the Purple Line|Deepa Anappara|2019
Mexican Gothic|Silvia Moreno-Garcia|2020
When No One Is Watching|Alyssa Cole|2020
Winter Counts|David Heska Wanbli Weiden|2020
Survivor's Guilt|Robyn Gigl|2022
`),
  },
  {
    id: 'time-fantasy',
    from: 'TIME',
    title: '100 Best Fantasy Books',
    note: 'TIME’s 100 best fantasy books of all time (2020) · oldest first · the books after 2000 come from a Goodreads reader’s copy of the list',
    kind: 'genre',
    genre: 'scifi',
    hue: 265,
    items: L(`
The Arabian Nights|Anonymous|1706
Le Morte d'Arthur|Thomas Malory|1485
Alice's Adventures in Wonderland|Lewis Carroll|1865
Through the Looking-Glass|Lewis Carroll|1871
Five Children and It|E. Nesbit|1905
Ozma of Oz|L. Frank Baum|1907
Mary Poppins|P.L. Travers|1934
The Lion, the Witch and the Wardrobe|C.S. Lewis|1950
The Palm-Wine Drinkard|Amos Tutuola|1952
The Voyage of the Dawn Treader|C.S. Lewis|1952
The Fellowship of the Ring|J.R.R. Tolkien|1954
My Life in the Bush of Ghosts|Amos Tutuola|1954
The Two Towers|J.R.R. Tolkien|1954
The Return of the King|J.R.R. Tolkien|1955
A Hero Born|Jin Yong|1957
The Once and Future King|T.H. White|1958
James and the Giant Peach|Roald Dahl|1961
The Phantom Tollbooth|Norton Juster|1961
A Wrinkle in Time|Madeleine L'Engle|1962
The Wandering Unicorn|Manuel Mujica Lainez|1965
Dragonflight|Anne McCaffrey|1968
The Last Unicorn|Peter S. Beagle|1968
A Wizard of Earthsea|Ursula K. Le Guin|1968
The Crystal Cave|Mary Stewart|1970
The Tombs of Atuan|Ursula K. Le Guin|1971
Watership Down|Richard Adams|1972
The Dark Is Rising|Susan Cooper|1965
The Princess Bride|William Goldman|1973
Tuck Everlasting|Natalie Babbitt|1975
A Swiftly Tilting Planet|Madeleine L'Engle|1978
The Bloody Chamber|Angela Carter|1978
The BFG|Roald Dahl|1980
Alanna: The First Adventure|Tamora Pierce|1983
Howl's Moving Castle|Diana Wynne Jones|1986
Redwall|Brian Jacques|1986
Swordspoint|Ellen Kushner|1986
The Lives of Christopher Chant|Diana Wynne Jones|1988
The Eye of the World|Robert Jordan|1990
Good Omens|Terry Pratchett|1990
Haroun and the Sea of Stories|Salman Rushdie|1990
Outlander|Diana Gabaldon|1991
Tigana|Guy Gavriel Kay|1990
The Golden Compass|Philip Pullman|1995
Neverwhere|Neil Gaiman|1996
Ella Enchanted|Gail Carson Levine|1997
The Subtle Knife|Philip Pullman|1997
Brown Girl in the Ring|Nalo Hopkinson|1998
Harry Potter and the Prisoner of Azkaban|J.K. Rowling|1999
Spindle's End|Robin McKinley|2000
A Storm of Swords|George R.R. Martin|2000
American Gods|Neil Gaiman|2001
The Wee Free Men|Terry Pratchett|2003
Harry Potter and the Half-Blood Prince|J.K. Rowling|2005
Mistborn: The Final Empire|Brandon Sanderson|2006
The Name of the Wind|Patrick Rothfuss|2007
Where the Mountain Meets the Moon|Grace Lin|2009
City of Glass|Cassandra Clare|2009
The Hundred Thousand Kingdoms|N.K. Jemisin|2010
Who Fears Death|Nnedi Okorafor|2010
The Way of Kings|Brandon Sanderson|2010
Akata Witch|Nnedi Okorafor|2011
The Night Circus|Erin Morgenstern|2011
Angelfall|Susan Ee|2011
The Song of Achilles|Madeline Miller|2011
A Stranger in Olondria|Sofia Samatar|2013
The Bone Clocks|David Mitchell|2014
The Buried Giant|Kazuo Ishiguro|2015
An Ember in the Ashes|Sabaa Tahir|2015
The Fifth Season|N.K. Jemisin|2015
Get in Trouble|Kelly Link|2015
The Grace of Kings|Ken Liu|2015
Shadowshaper|Daniel José Older|2015
Six of Crows|Leigh Bardugo|2015
The Wrath and the Dawn|Renée Ahdieh|2015
All the Birds in the Sky|Charlie Jane Anders|2016
A Torch Against the Night|Sabaa Tahir|2016
The Wall of Storms|Ken Liu|2016
Beasts Made of Night|Tochi Onyebuchi|2017
The Black Tides of Heaven|Neon Yang|2017
The Changeling|Victor LaValle|2017
The Stone Sky|N.K. Jemisin|2017
Jade City|Fonda Lee|2017
Aru Shah and the End of Time|Roshani Chokshi|2018
Empire of Sand|Tasha Suri|2018
The Poppy War|R.F. Kuang|2018
Witchmark|C.L. Polk|2018
Blanca & Roja|Anna-Marie McLemore|2018
Children of Blood and Bone|Tomi Adeyemi|2018
Circe|Madeline Miller|2018
Trail of Lightning|Rebecca Roanhorse|2018
Black Leopard, Red Wolf|Marlon James|2019
Children of Virtue and Vengeance|Tomi Adeyemi|2019
The Dragon Republic|R.F. Kuang|2019
Gods of Jade and Shadow|Silvia Moreno-Garcia|2019
Queen of the Conquered|Kacen Callender|2019
The Rage of Dragons|Evan Winter|2019
We Hunt the Flame|Hafsah Faizal|2019
Pet|Akwaeke Emezi|2019
Elatsoe|Darcie Little Badger|2020
Woven in Moonlight|Isabel Ibañez|2020
The Invisible Life of Addie LaRue|V.E. Schwab|2020
`),
  },
  {
    id: 'time-ya',
    from: 'TIME',
    title: '100 Best Young Adult Books',
    note: 'TIME’s 100 best YA books of all time (2021) · oldest first · the books after 2011 come from a Goodreads reader’s copy of the list',
    kind: 'genre',
    genre: 'ya',
    hue: 190,
    items: L(`
Little Women|Louisa May Alcott|1868
Anne of Green Gables|L. M. Montgomery|1908
A Tree Grows in Brooklyn|Betty Smith|1943
The Diary of a Young Girl|Anne Frank|1947
The Catcher in the Rye|J.D. Salinger|1951
Lord of the Flies|William Golding|1954
To Kill a Mockingbird|Harper Lee|1960
From the Mixed-Up Files of Mrs. Basil E. Frankweiler|E.L. Konigsburg|1967
A Wizard of Earthsea|Ursula K. Le Guin|1968
I'll Get There. It Better Be Worth the Trip|John Donovan|1969
Are You There God? It's Me, Margaret.|Judy Blume|1970
A Hero Ain't Nothin' but a Sandwich|Alice Childress|1973
Forever|Judy Blume|1975
Tuck Everlasting|Natalie Babbitt|1975
Roll of Thunder, Hear My Cry|Mildred D. Taylor|1976
A Swiftly Tilting Planet|Madeleine L'Engle|1978
The Westing Game|Ellen Raskin|1978
Homecoming|Cynthia Voigt|1981
The House on Mango Street|Sandra Cisneros|1983
Weetzie Bat|Francesca Lia Block|1989
The Giver|Lois Lowry|1993
Ella Enchanted|Gail Carson Levine|1997
Holes|Louis Sachar|1998
If You Come Softly|Jacqueline Woodson|1998
Angus, Thongs and Full-Frontal Snogging|Louise Rennison|1999
Monster|Walter Dean Myers|1999
Speak|Laurie Halse Anderson|1999
Stargirl|Jerry Spinelli|2000
The Princess Diaries|Meg Cabot|2000
A Step from Heaven|An Na|2000
Rainbow Boys|Alex Sanchez|2001
The Sisterhood of the Traveling Pants|Ann Brashares|2001
Before We Were Free|Julia Alvarez|2002
Feed|M.T. Anderson|2002
Persepolis|Marjane Satrapi|2000
How I Live Now|Meg Rosoff|2004
Code Talker|Joseph Bruchac|2005
Elsewhere|Gabrielle Zevin|2005
The Book Thief|Markus Zusak|2005
The Lightning Thief|Rick Riordan|2005
American Born Chinese|Gene Luen Yang|2006
Copper Sun|Sharon Draper|2006
Tyrell|Coe Booth|2006
Graceling|Kristin Cashore|2008
The Hunger Games|Suzanne Collins|2008
Ship Breaker|Paolo Bacigalupi|2010
Akata Witch|Nnedi Okorafor|2011
Daughter of Smoke & Bone|Laini Taylor|2011
Legend|Marie Lu|2011
Me and Earl and the Dying Girl|Jesse Andrews|2012
The Fault in Our Stars|John Green|2012
Aristotle and Dante Discover the Secrets of the Universe|Benjamin Alire Sáenz|2012
Code Name Verity|Elizabeth Wein|2012
Every Day|David Levithan|2012
If You Could Be Mine|Sara Farizan|2013
March: Book One|John Lewis|2013
Brown Girl Dreaming|Jacqueline Woodson|2014
To All the Boys I've Loved Before|Jenny Han|2014
I'll Give You the Sun|Jandy Nelson|2014
Noggin|John Corey Whaley|2014
The Crossover|Kwame Alexander|2014
An Ember in the Ashes|Sabaa Tahir|2015
Dumplin'|Julie Murphy|2015
Everything, Everything|Nicola Yoon|2015
March: Book Two|John Lewis|2015
More Happy Than Not|Adam Silvera|2015
Simon vs. the Homo Sapiens Agenda|Becky Albertalli|2015
Six of Crows|Leigh Bardugo|2015
Salt to the Sea|Ruta Sepetys|2016
Scythe|Neal Shusterman|2016
The Sun Is Also a Star|Nicola Yoon|2016
We Are the Ants|Shaun David Hutchinson|2016
When the Moon Was Ours|Anna-Marie McLemore|2016
The Hate U Give|Angie Thomas|2017
Allegedly|Tiffany D. Jackson|2017
American Street|Ibi Zoboi|2017
Dear Martin|Nic Stone|2017
I Am Not Your Perfect Mexican Daughter|Erika L. Sánchez|2017
Long Way Down|Jason Reynolds|2017
The 57 Bus|Dashka Slater|2017
The Marrow Thieves|Cherie Dimaline|2017
We Are Okay|Nina LaCour|2017
When Dimple Met Rishi|Sandhya Menon|2017
A Very Large Expanse of Sea|Tahereh Mafi|2018
Children of Blood and Bone|Tomi Adeyemi|2018
Darius the Great Is Not Okay|Adib Khorram|2018
The Astonishing Color of After|Emily X.R. Pan|2018
The Poet X|Elizabeth Acevedo|2018
Frankly in Love|David Yoon|2019
Laura Dean Keeps Breaking Up with Me|Mariko Tamaki|2019
Like a Love Story|Abdi Nazemian|2019
Pet|Akwaeke Emezi|2019
With the Fire on High|Elizabeth Acevedo|2019
The Black Flamingo|Dean Atta|2019
Felix Ever After|Kacen Callender|2020
Stamped: Racism, Antiracism, and You|Jason Reynolds|2020
The Henna Wars|Adiba Jaigirdar|2020
We Are Not Free|Traci Chee|2020
You Should See Me in a Crown|Leah Johnson|2020
Firekeeper's Daughter|Angeline Boulley|2021
`),
  },
  {
    id: 'time-children',
    from: 'TIME',
    title: '100 Best Children’s Books',
    note: 'TIME’s 100 best children’s books of all time (2015), with the Library of Congress and booksellers · TIME’s order',
    kind: 'genre',
    genre: 'kids',
    hue: 95,
    items: L(`
Where the Wild Things Are|Maurice Sendak|1963
The Snowy Day|Ezra Jack Keats|1962
Goodnight Moon|Margaret Wise Brown|1947
Blueberries for Sal|Robert McCloskey|1948
Little Bear|Else Holmelund Minarik|1957
Owl Moon|Jane Yolen|1987
The Giving Tree|Shel Silverstein|1964
The True Story of the Three Little Pigs|Jon Scieszka|1989
Tuesday|David Wiesner|1991
Where the Sidewalk Ends|Shel Silverstein|1974
Harold and the Purple Crayon|Crockett Johnson|1955
Make Way for Ducklings|Robert McCloskey|1941
Olivia|Ian Falconer|2000
Madeline|Ludwig Bemelmans|1939
Anno's Journey|Mitsumasa Anno|1977
Frog and Toad Are Friends|Arnold Lobel|1970
Click, Clack, Moo|Doreen Cronin|2000
The Story of Ferdinand|Munro Leaf|1936
Don't Let the Pigeon Drive the Bus!|Mo Willems|2003
The Lorax|Dr. Seuss|1971
Corduroy|Don Freeman|1968
I Want My Hat Back|Jon Klassen|2011
Miss Rumphius|Barbara Cooney|1982
Brave Irene|William Steig|1986
Alexander and the Terrible, Horrible, No Good, Very Bad Day|Judith Viorst|1972
The Cat in the Hat|Dr. Seuss|1957
Press Here|Hervé Tullet|2010
The Day the Crayons Quit|Drew Daywalt|2013
Whistle for Willie|Ezra Jack Keats|1964
The Garden of Abdul Gasazi|Chris Van Allsburg|1979
Yertle the Turtle|Dr. Seuss|1958
Millions of Cats|Wanda Gág|1928
Chicka Chicka Boom Boom|Bill Martin Jr.|1989
A Bear Called Paddington|Michael Bond|1958
Winnie-the-Pooh|A.A. Milne|1926
The Tale of Peter Rabbit|Beatrix Potter|1902
Mike Mulligan and His Steam Shovel|Virginia Lee Burton|1939
Go, Dog. Go!|P.D. Eastman|1961
Mama Don't Allow|Thacher Hurd|1984
Eloise|Kay Thompson|1955
Bread and Jam for Frances|Russell Hoban|1964
Amelia Bedelia|Peggy Parish|1963
Love You Forever|Robert Munsch|1986
Animalia|Graeme Base|1986
In the Night Kitchen|Maurice Sendak|1970
Diary of a Wombat|Jackie French|2002
Tikki Tikki Tembo|Arlene Mosel|1968
Extra Yarn|Mac Barnett|2012
Good Dog, Carl|Alexandra Day|1985
My Father's Dragon|Ruth Stiles Gannett|1948
Hello, Rock|Roger Bradfield|1964
The Gruffalo|Julia Donaldson|1999
Sylvester and the Magic Pebble|William Steig|1969
The Important Book|Margaret Wise Brown|1949
Jazz|Walter Dean Myers|2006
The Stranger|Chris Van Allsburg|1986
The Very Hungry Caterpillar|Eric Carle|1969
Today I Will Fly!|Mo Willems|2008
Jenny and the Cat Club|Esther Averill|1944
The Runaway Bunny|Margaret Wise Brown|1942
Pippi Longstocking|Astrid Lindgren|1945
Journey|Aaron Becker|2013
Green Eggs and Ham|Dr. Seuss|1960
The Red Balloon|Albert Lamorisse|1956
Little Owl's Night|Divya Srinivasan|2013
Paddle-to-the-Sea|Holling Clancy Holling|1941
Katy and the Big Snow|Virginia Lee Burton|1943
A Sick Day for Amos McGee|Philip C. Stead|2010
Slow Loris|Alexis Deacon|2007
The Color Kittens|Margaret Wise Brown|1949
The Fantastic Flying Books of Mr. Morris Lessmore|William Joyce|2012
Oh, the Places You'll Go!|Dr. Seuss|1990
The Little Engine That Could|Watty Piper|1930
Cars and Trucks and Things That Go|Richard Scarry|1974
The New Kid on the Block|Jack Prelutsky|1983
How Rocket Learned to Read|Tad Hills|2010
The Stinky Cheese Man and Other Fairly Stupid Tales|Jon Scieszka|1992
The Story of Babar|Jean de Brunhoff|1931
The Three Questions|Jon J. Muth|2002
Grandfather's Journey|Allen Say|1993
We Are the Ship|Kadir Nelson|2008
We're Going on a Bear Hunt|Michael Rosen|1989
Arthur's Nose|Marc Brown|1976
If You Give a Mouse a Cookie|Laura Numeroff|1985
Sayonara, Mrs. Kackleman|Maira Kalman|1989
Miss Nelson Is Missing!|Harry Allard|1977
Lilly's Purple Plastic Purse|Kevin Henkes|1996
Alligator Pie|Dennis Lee|1974
Everyone Poops|Taro Gomi|1977
Rain Makes Applesauce|Julian Scheer|1963
Lon Po Po|Ed Young|1989
The Berenstain Bears and the Spooky Old Tree|Stan Berenstain|1978
Mr. Popper's Penguins|Richard Atwater|1938
Library Lion|Michelle Knudsen|2006
The Real Mother Goose|Blanche Fisher Wright|1916
Harry the Dirty Dog|Gene Zion|1956
Out of My Mind|Sharon M. Draper|2010
The Poky Little Puppy|Janette Sebring Lowrey|1938
Pete the Cat: I Love My White Shoes|Eric Litwin|2010
Stellaluna|Janell Cannon|1993
`),
  },
  {
    id: 'gr-best-ever',
    from: 'Goodreads',
    title: 'Best Books Ever',
    note: 'Goodreads readers’ votes, the top 99 · in vote order',
    kind: 'reader',
    hue: 10,
    items: L(`
The Hunger Games|Suzanne Collins|2008
Harry Potter and the Order of the Phoenix|J.K. Rowling|2003
Pride and Prejudice|Jane Austen|1813
To Kill a Mockingbird|Harper Lee|1960
The Book Thief|Markus Zusak|1998
Twilight|Stephenie Meyer|2005
Animal Farm|George Orwell|1945
J.R.R. Tolkien 4-Book Boxed Set: The Hobbit and The Lord of the Rings|J.R.R. Tolkien|2021
The Chronicles of Narnia|C.S. Lewis|1970
The Fault in Our Stars|John Green|2010
The Picture of Dorian Gray|Oscar Wilde|1890
The Lightning Thief|Rick Riordan|2005
Wuthering Heights|Emily Brontë|1846
The Giving Tree|Shel Silverstein|1963
The Perks of Being a Wallflower|Stephen Chbosky|1999
The Little Prince|Antoine de Saint-Exupéry|2003
Gone with the Wind|Margaret Mitchell|1936
Jane Eyre|Charlotte Brontë|1847
The Great Gatsby|F. Scott Fitzgerald|1920
Crime and Punishment|Fyodor Dostoevsky|1917
The Da Vinci Code|Dan Brown|2003
Divergent|Veronica Roth|2010
Alice’s Adventures in Wonderland / Through the Looking-Glass|Lewis Carroll|1881
Anne of Green Gables|L.M. Montgomery|1908
Les Misérables|Victor Hugo|1862
The Alchemist|Paulo Coelho|2010
Memoirs of a Geisha|Arthur Golden|1997
Lord of the Flies|William Golding|1954
Romeo and Juliet|William Shakespeare|1597
Brave New World|Aldous Huxley|1932
1984|George Orwell|1949
The Hitchhiker's Guide to the Galaxy|Douglas Adams|1979
Fahrenheit 451|Ray Bradbury|1953
City of Bones|Cassandra Clare|2007
Dracula|Bram Stoker|1897
The Help|Kathryn Stockett|2009
Charlotte’s Web|E.B. White|1952
Of Mice and Men|John Steinbeck|1937
Little Women|Louisa May Alcott|1848
The Catcher in the Rye|J.D. Salinger|1951
Ender’s Game|Orson Scott Card|1985
The Outsiders|S.E. Hinton|1967
A Thousand Splendid Suns|Khaled Hosseini|2007
One Hundred Years of Solitude|Gabriel García Márquez|1971
A Game of Thrones|George R.R. Martin|1996
The Secret Garden|Frances Hodgson Burnett|1911
The Princess Bride|William Goldman|1973
Harry Potter and the Deathly Hallows|J.K. Rowling|2007
Frankenstein|Mary Wollstonecraft Shelley|1818
The Time Traveler's Wife|Audrey Niffenegger|2003
The Odyssey|Homer|1946
The Handmaid’s Tale|Margaret Atwood|1985
The Girl With the Dragon Tattoo|Stieg Larsson|2011
The Giver|Lois Lowry|1993
Harry Potter and the Prisoner of Azkaban|J.K. Rowling|1999
The Kite Runner|Khaled Hosseini|2003
A Wrinkle in Time|Madeleine L'Engle|1962
Dune|Frank Herbert|1965
Green Eggs and Ham|Dr. Seuss|1960
Where the Wild Things Are|Maurice Sendak|1985
The Lovely Bones|Alice Sebold|2000
The Adventures of Huckleberry Finn|Mark Twain|1960
Life of Pi|Yann Martel|2000
Lolita|Vladimir Nabokov|1777
A Tale of Two Cities|Charles Dickens|1832
Slaughterhouse-Five|Kurt Vonnegut Jr.|1956
The Bell Jar|Sylvia Plath|1948
Matilda|Roald Dahl|1988
Harry Potter and the Philosopher's Stone|J.K. Rowling|1997
Water for Elephants|Sara Gruen|2006
The Stand|Stephen King|1978
Catch-22|Joseph Heller|1961
The Adventures of Sherlock Holmes|Arthur Conan Doyle|1892
Rebecca|Daphne du Maurier|1938
A Clockwork Orange|Anthony Burgess|1962
The Pillars of the Earth|Ken Follett|1989
Watership Down|Richard Adams|1972
The Color Purple|Alice Walker|1976
Great Expectations|Charles Dickens|1861
The Fellowship of the Ring|J.R.R. Tolkien|1954
Anna Karenina|Leo Tolstoy|1944
Outlander|Diana Gabaldon|1991
The Elephant Tree|R.D. Ronald|2010
The Brothers Karamazov|Fyodor Dostoevsky|1948
One Flew Over the Cuckoo’s Nest|Ken Kesey|1962
My Sister's Keeper|Jodi Picoult|2004
The Zombie Room|R.D. Ronald|2012
A Tree Grows in Brooklyn|Betty Smith|1943
The Road|Cormac McCarthy|2006
Harry Potter and the Goblet of Fire|J.K. Rowling|2000
Gone Girl|Gillian Flynn|2011
And Then There Were None|Agatha Christie|1939
The Golden Compass|Philip Pullman|2016
Siddhartha|Hermann Hesse|1922
Vampire Academy|Richelle Mead|2007
Don Quixote|Miguel de Cervantes Saavedra|2020
The Old Man and the Sea|Ernest Hemingway|1952
Angela's Ashes|Frank McCourt|1996
The Stranger|Albert Camus|1942
`),
  },
  {
    id: 'gr-crime',
    from: 'Goodreads',
    title: 'Best Crime & Mystery',
    note: 'Goodreads readers’ votes, the top 98 · in vote order',
    kind: 'reader',
    genre: 'mystery',
    hue: 51,
    items: L(`
The Girl With the Dragon Tattoo|Stieg Larsson|2011
And Then There Were None|Agatha Christie|1939
Angels & Demons|Dan Brown|2000
Rebecca|Daphne du Maurier|1938
In Cold Blood|Truman Capote|1965
Gone Girl|Gillian Flynn|2011
The Godfather|Mario Puzo|1969
Shutter Island|Dennis Lehane|2003
The Lovely Bones|Alice Sebold|2000
Mystic River|Dennis Lehane|2001
Red Dragon|Thomas Harris|1981
The Name of the Rose|Umberto Eco|1984
The Shadow of the Wind|Carlos Ruiz Zafón|2009
The Big Sleep|Raymond Chandler|1939
The Alienist|Caleb Carr|1994
The Maltese Falcon|Dashiell Hammett|1929
In the Woods|Tana French|2001
One for the Money|Janet Evanovich|1994
The Elephant Tree|R.D. Ronald|2010
Presumed Innocent|Scott Turow|1987
The Bone Collector|Jeffery Deaver|1996
Perfume: The Story of a Murderer|Patrick Süskind|1999
A Time to Kill|John Grisham|1989
Midnight in the Garden of Good and Evil|John Berendt|1785
Dr. Jekyll and Mr. Hyde|Robert Louis Stevenson|1875
Dark Places|Gillian Flynn|2009
The Mysterious Affair at Styles|Agatha Christie|1920
The Thirteenth Tale|Diane Setterfield|2006
The Complete Stories and Poems|Edgar Allan Poe|1938
The Zombie Room|R.D. Ronald|2012
A Study in Scarlet|Arthur Conan Doyle|1887
Sharp Objects|Gillian Flynn|2006
The Count of Monte Cristo|Alexandre Dumas|1920
The Woman in White|Wilkie Collins|1800
Postmortem|Patricia Daniels Cornwell|1990
A Is for Alibi|Sue Grafton|1982
The Lincoln Lawyer|Michael Connelly|1895
Murder on the Orient Express|Agatha Christie|1933
The Talented Mr. Ripley|Patricia Highsmith|1955
1st to Die|James Patterson|2001
The Curious Incident of the Dog in the Night-Time|Mark Haddon|2002
The Pelican Brief|John Grisham|1992
No Country for Old Men|Cormac McCarthy|1900
Killing Floor|Lee Child|1997
Crime and Punishment|Fyodor Dostoevsky|1917
The Day of the Jackal|Frederick Forsyth|1971
The Historian|Elizabeth Kostova|2005
The Poet|Michael Connelly|1996
Naked in Death|J.D. Robb|1995
The Black Dahlia|James Ellroy|1987
Hidden Pictures|Jason Rekulak|2022
The Secret History|Donna Tartt|1992
The Moonstone|Wilkie Collins|1800
The No. 1 Ladies' Detective Agency|Alexander McCall Smith|1997
Gorky Park|Martin Cruz Smith|1981
Smilla's Sense of Snow|Peter Høeg|2010
The Girl on the Train|Paula Hawkins|2014
The Devil in the White City: Murder, Magic, and Madness at the Fair That Changed America|Erik Larson|2003
Eye of the Needle|Ken Follett|1978
Tinker, Tailor, Soldier, Spy|John le Carré|1974
Local Woman Missing|Mary Kubica|2021
A Great Deliverance|Elizabeth George|1988
The Bourne Identity|Robert Ludlum|1980
The Beekeeper's Apprentice|Laurie R. King|1997
The Hound of the Baskervilles|Arthur Conan Doyle|1900
Before I Go to Sleep|S.J. Watson|2011
The Sweetness at the Bottom of the Pie|Alan Bradley|2009
Those Empty Eyes|Charlie Donlea|2023
Along Came a Spider|James Patterson|1993
The Black Echo|Michael Connelly|1992
An Unsuitable Job for a Woman|P.D. James|1972
The Surgeon|Tess Gerritsen|2001
The Thin Man|Dashiell Hammett|1934
Different Seasons|Stephen King|1982
Storm Front|Jim Butcher|2000
None of This Is True|Lisa Jewell|2023
Never Lie|Freida McFadden|2022
What Lies in the Woods|Kate Alice Marshall|2023
Case Histories|Kate Atkinson|2004
Deception Point|Dan Brown|2001
Crocodile on the Sandbank|Elizabeth Peters|1975
Snow Falling on Cedars|David Guterson|1994
American Psycho|Bret Easton Ellis|1991
Big Little Lies|Liane Moriarty|2014
The Paris Apartment|Lucy Foley|2020
Tell No One|Harlan Coben|2000
The Woman in the Window|A.J. Finn|2017
The Woman in Cabin 10|Ruth Ware|2016
The Girl Who Played with Fire|Stieg Larsson|2009
Pretty Girls|Karin Slaughter|2001
Rules of Prey|John Sandford|1989
The Postman Always Rings Twice|James M. Cain|1934
The Secret of the Old Clock|Carolyn Keene|1930
The Only One Left|Riley Sager|2023
The Housemaid's Secret|Freida McFadden|2023
You|Caroline Kepnes|2014
Lock Every Door|Riley Sager|2019
Fight Club|Chuck Palahniuk|1996
`),
  },
  {
    id: 'gr-21st',
    from: 'Goodreads',
    title: 'Best Books of the 21st Century',
    note: 'Goodreads readers’ votes, the top 98 · in vote order',
    kind: 'reader',
    hue: 92,
    items: L(`
Harry Potter and the Deathly Hallows|J.K. Rowling|2007
The Hunger Games|Suzanne Collins|2008
The Kite Runner|Khaled Hosseini|2003
The Book Thief|Markus Zusak|1998
Harry Potter and the Half-Blood Prince|J.K. Rowling|2005
Harry Potter and the Order of the Phoenix|J.K. Rowling|2003
The Help|Kathryn Stockett|2009
A Thousand Splendid Suns|Khaled Hosseini|2007
The Girl With the Dragon Tattoo|Stieg Larsson|2011
Life of Pi|Yann Martel|2000
Catching Fire|Suzanne Collins|2009
The Time Traveler's Wife|Audrey Niffenegger|2003
The Fault in Our Stars|John Green|2010
The Road|Cormac McCarthy|2006
The Da Vinci Code|Dan Brown|2003
The Curious Incident of the Dog in the Night-Time|Mark Haddon|2002
Water for Elephants|Sara Gruen|2006
Mockingjay|Suzanne Collins|2010
The Lovely Bones|Alice Sebold|2000
Middlesex|Jeffrey Eugenides|2002
The Lightning Thief|Rick Riordan|2005
Divergent|Veronica Roth|2010
Atonement|Ian McEwan|2001
Twilight|Stephenie Meyer|2005
The Shadow of the Wind|Carlos Ruiz Zafón|2009
The Secret Life of Bees|Sue Monk Kidd|2000
The Glass Castle|Jeannette Walls|2005
City of Bones|Cassandra Clare|2007
American Gods|Neil Gaiman|2001
Extremely Loud & Incredibly Close|Jonathan Safran Foer|2005
My Sister's Keeper|Jodi Picoult|2004
Never Let Me Go|Kazuo Ishiguro|2005
Angels & Demons|Dan Brown|2000
The Girl Who Played with Fire|Stieg Larsson|2009
Cloud Atlas|David Mitchell|2004
The Guernsey Literary and Potato Peel Pie Society|Mary Ann Shaffer|2008
The Host|Stephenie Meyer|2008
The Girl Who Kicked the Hornet’s Nest|Stieg Larsson|2011
Kafka on the Shore|Haruki Murakami|2002
Eclipse|Stephenie Meyer|2006
Eat, Pray, Love|Elizabeth Gilbert|2001
The Name of the Wind|Patrick Rothfuss|2007
New Moon|Stephenie Meyer|2006
Room|Emma Donoghue|2010
Gone Girl|Gillian Flynn|2011
City of Glass|Cassandra Clare|2009
The Graveyard Book|Neil Gaiman|2008
The Night Circus|Erin Morgenstern|2011
The Corrections|Jonathan Franzen|2001
Freakonomics: A Rogue Economist Explores the Hidden Side of Everything|Steven D. Levitt|2005
City of Ashes|Cassandra Clare|2007
The Brief Wondrous Life of Oscar Wao|Junot Díaz|2007
The Devil in the White City: Murder, Magic, and Madness at the Fair That Changed America|Erik Larson|2003
All the Light We Cannot See|Anthony Doerr|2014
No Country for Old Men|Cormac McCarthy|1900
Bel Canto|Ann Patchett|2001
The Thirteenth Tale|Diane Setterfield|2006
The Complete Persepolis|Marjane Satrapi|2023
The Art of Racing in the Rain|Garth Stein|2008
A Short History of Nearly Everything|Bill Bryson|2003
Marley and Me: Life and Love With the World’s Worst Dog|John Grogan|2007
Vampire Academy|Richelle Mead|2007
The Other Boleyn Girl|Philippa Gregory|2001
The Historian|Elizabeth Kostova|2005
Oryx and Crake|Margaret Atwood|2002
The Namesake|Jhumpa Lahiri|2003
Snow Flower and the Secret Fan|Lisa See|2005
Everything is Illuminated|Jonathan Safran Foer|2002
Jonathan Strange & Mr Norrell|Susanna Clarke|2001
The Memory Keeper's Daughter|Kim Edwards|2005
Unbroken: A World War II Story of Survival, Resilience and Redemption|Laura Hillenbrand|2010
The God Delusion: A Study of Religious Belief and Skepticism|Richard Dawkins|2001
The Shack: Where Tragedy Confronts Eternity|William Paul Young|2007
Lamb: The Gospel According to Biff, Christ’s Childhood Pal|Christopher Moore|2002
Sarah's Key|Tatiana de Rosnay|2006
Three Cups of Tea: One Man's Mission to Promote Peace ... One School at a Time|Greg Mortenson|2006
Nineteen Minutes|Jodi Picoult|2006
The Boy in the Striped Pajamas|John Boyne|2007
Looking for Alaska|John Green|2005
11/22/63|Stephen King|2010
Ready Player One|Ernest Cline|2008
Blink: The Power of Thinking Without Thinking|Malcolm Gladwell|2004
The History of Love|Nicole Krauss|2005
The White Tiger|Aravind Adiga|2008
What Is the What|Dave Eggers|2006
The Omnivore's Dilemma: A Natural History of Four Meals|Michael Pollan|2006
Gilead|Marilynne Robinson|2004
The Martian|Andy Weir|2011
The Year of Magical Thinking|Joan Didion|2005
John Adams|David McCullough|2001
Empire Falls|Richard Russo|2001
Dress Your Family in Corduroy and Denim|David Sedaris|2004
The Story of Edgar Sawtelle|David Wroblewski|2008
A Million Little Pieces|James Frey|2003
Insurgent|Veronica Roth|2011
God Is Not Great: How Religion Poisons Everything|Christopher Hitchens|2007
Anansi Boys|Neil Gaiman|2005
Eats, Shoots & Leaves: The Zero Tolerance Approach to Punctuation|Lynne Truss|2002
`),
  },
  {
    id: 'gr-everyone',
    from: 'Goodreads',
    title: 'Books Everyone Should Read Once',
    note: 'Goodreads readers’ votes, the top 97 · in vote order',
    kind: 'reader',
    hue: 133,
    items: L(`
To Kill a Mockingbird|Harper Lee|1960
Pride and Prejudice|Jane Austen|1813
The Diary of a Young Girl|Anne Frank|2001
Harry Potter and the Sorcerer's Stone|J.K. Rowling|2000
1984|George Orwell|1949
Animal Farm|George Orwell|1945
The Little Prince|Antoine de Saint-Exupéry|2003
The Great Gatsby|F. Scott Fitzgerald|1920
The Catcher in the Rye|J.D. Salinger|1951
The Lord of the Rings|J.R.R. Tolkien|1954
The Book Thief|Markus Zusak|1998
Jane Eyre|Charlotte Brontë|1847
The Chronicles of Narnia|C.S. Lewis|1970
Lord of the Flies|William Golding|1954
Romeo and Juliet|William Shakespeare|1597
The Kite Runner|Khaled Hosseini|2003
Harry Potter and the Deathly Hallows|J.K. Rowling|2007
The Giver|Lois Lowry|1993
The Giving Tree|Shel Silverstein|1963
The Hunger Games|Suzanne Collins|2008
Little Women|Louisa May Alcott|1848
Charlotte’s Web|E.B. White|1952
The Hobbit, or There and Back Again|J.R.R. Tolkien|1966
Fahrenheit 451|Ray Bradbury|1953
Of Mice and Men|John Steinbeck|1937
Harry Potter and the Prisoner of Azkaban|J.K. Rowling|1999
Green Eggs and Ham|Dr. Seuss|1960
Wuthering Heights|Emily Brontë|1846
The Picture of Dorian Gray|Oscar Wilde|1890
Alice’s Adventures in Wonderland / Through the Looking-Glass|Lewis Carroll|1881
Night|Elie Wiesel|1960
The Holy Bible: King James Version|Anonymous|2017
Gone with the Wind|Margaret Mitchell|1936
Harry Potter and the Goblet of Fire|J.K. Rowling|2000
The Hitchhiker’s Guide to the Galaxy|Douglas Adams|1979
Harry Potter and the Philosopher's Stone|J.K. Rowling|1997
Hamlet|William Shakespeare|1603
Harry Potter and the Half-Blood Prince|J.K. Rowling|2005
The Adventures of Huckleberry Finn|Mark Twain|1960
Tolkien On Fairy-stories|J.R.R. Tolkien|2008
Les Misérables|Victor Hugo|1862
Brave New World and Brave New World Revisited|Aldous Huxley|1942
The Elephant Tree|R.D. Ronald|2010
The Help|Kathryn Stockett|2009
The Secret Garden|Frances Hodgson Burnett|1911
The Lion, the Witch and the Wardrobe|C.S. Lewis|1950
Memoirs of a Geisha|Arthur Golden|1997
The Zombie Room|R.D. Ronald|2012
The Odyssey|Homer|1946
A Christmas Carol|Charles Dickens|1843
The Cat in the Hat|Dr. Seuss|1957
The Outsiders|S.E. Hinton|1967
The Girl With the Dragon Tattoo|Stieg Larsson|2011
A Thousand Splendid Suns|Khaled Hosseini|2007
One Hundred Years of Solitude|Gabriel García Márquez|1971
Anne of Green Gables|L.M. Montgomery|1908
The Grapes of Wrath|John Steinbeck|1939
The Count of Monte Cristo|Alexandre Dumas|1920
Where the Sidewalk Ends|Shel Silverstein|1974
The Stranger|Albert Camus|1942
The Handmaid’s Tale|Margaret Atwood|1985
Ender’s Game|Orson Scott Card|1985
Where the Wild Things Are|Maurice Sendak|1985
The Color Purple|Alice Walker|1976
The Adventures of Tom Sawyer|Mark Twain|1817
A Tale of Two Cities|Charles Dickens|1832
Frankenstein|Mary Wollstonecraft Shelley|1818
Life of Pi|Yann Martel|2000
One Flew Over the Cuckoo’s Nest|Ken Kesey|1962
Anna Karenina|Leo Tolstoy|1944
Oh, the Places You’ll Go!|Dr. Seuss|1990
Brave New World|Aldous Huxley|1932
The Fellowship of the Ring|J.R.R. Tolkien|1954
Tuesdays with Morrie: An Old Man, a Young Man, and Life's Greatest Lesson|Mitch Albom|1994
Gone Girl|Gillian Flynn|2011
The Old Man and the Sea|Ernest Hemingway|1952
Dark Places|Gillian Flynn|2009
Slaughterhouse-Five|Kurt Vonnegut Jr.|1956
A Clockwork Orange|Anthony Burgess|1962
Winnie-the-Pooh|A.A. Milne|1925
Catch-22|Joseph Heller|1961
Shutter Island|Dennis Lehane|2003
Macbeth|William Shakespeare|1508
The Alchemist|Paulo Coelho|2010
The Scarlet Letter|Nathaniel Hawthorne|1800
The Metamorphosis|Franz Kafka|1996
Twilight|Stephenie Meyer|2005
Siddhartha|Hermann Hesse|1922
The Time Traveler's Wife|Audrey Niffenegger|2003
Lolita|Vladimir Nabokov|1777
The Girl Who Played with Fire|Stieg Larsson|2009
Goodnight Moon|Margaret Wise Brown|1947
The Girl on the Train|Paula Hawkins|2014
War and Peace|Leo Tolstoy|1845
All Quiet on the Western Front|Erich Maria Remarque|1956
A Tree Grows in Brooklyn|Betty Smith|1943
Harry Potter and the Chamber of Secrets|J.K. Rowling|1998
`),
  },
  {
    id: 'gr-20th',
    from: 'Goodreads',
    title: 'Best Books of the 20th Century',
    note: 'Goodreads readers’ votes, the top 100 · in vote order',
    kind: 'reader',
    hue: 174,
    items: L(`
To Kill a Mockingbird|Harper Lee|1960
1984|George Orwell|1949
Harry Potter and the Philosopher's Stone|J.K. Rowling|1997
The Great Gatsby|F. Scott Fitzgerald|1920
Animal Farm|George Orwell|1945
The Hobbit, or There and Back Again|J.R.R. Tolkien|1966
The Little Prince|Antoine de Saint-Exupéry|2003
Fahrenheit 451|Ray Bradbury|1953
The Catcher in the Rye|J.D. Salinger|1951
The Lion, the Witch and the Wardrobe|C.S. Lewis|1950
The Grapes of Wrath|John Steinbeck|1939
One Hundred Years of Solitude|Gabriel García Márquez|1971
Brave New World|Aldous Huxley|1932
Gone with the Wind|Margaret Mitchell|1936
Of Mice and Men|John Steinbeck|1937
Harry Potter and the Prisoner of Azkaban|J.K. Rowling|1999
The Giver|Lois Lowry|1993
Lord of the Flies|William Golding|1954
Slaughterhouse-Five|Kurt Vonnegut Jr.|1956
Lolita|Vladimir Nabokov|1777
East of Eden|John Steinbeck|1952
The Handmaid's Tale|Margaret Atwood|1985
The Fellowship of the Ring|J.R.R. Tolkien|1954
One Flew Over the Cuckoo’s Nest|Ken Kesey|1962
The Stranger|Albert Camus|1942
Memoirs of a Geisha|Arthur Golden|1997
The Ultimate Hitchhiker’s Guide to the Galaxy|Douglas Adams|2012
Charlotte’s Web|E.B. White|1952
Harry Potter and the Chamber of Secrets|J.K. Rowling|1998
The Chronicles of Narnia|C.S. Lewis|1970
The Old Man and the Sea|Ernest Hemingway|1952
A Wrinkle in Time|Madeleine L'Engle|1962
The Return of the King|J.R.R. Tolkien|1950
Ender’s Game|Orson Scott Card|1985
The Giving Tree|Shel Silverstein|1963
The Two Towers|J.R.R. Tolkien|1954
Night|Elie Wiesel|1960
The Bell Jar|Sylvia Plath|1948
A Tree Grows in Brooklyn|Betty Smith|1943
The Alchemist|Paulo Coelho|2010
Watership Down|Richard Adams|1972
Anne of Green Gables|L.M. Montgomery|1908
In Cold Blood|Truman Capote|1965
The Color Purple|Alice Walker|1976
Green Eggs and Ham|Dr. Seuss|1960
The Metamorphosis|Franz Kafka|1996
Atlas Shrugged|Ayn Rand|1936
The Poisonwood Bible|Barbara Kingsolver|1998
Love in the Time of Cholera|Gabriel García Márquez|1985
The Secret Garden|Frances Hodgson Burnett|1911
Rebecca|Daphne du Maurier|1938
Siddhartha|Hermann Hesse|1922
The Complete Sherlock Holmes|Arthur Conan Doyle|1900
The Name of the Rose|Umberto Eco|1984
Dune|Frank Herbert|1965
The Unbearable Lightness of Being|Milan Kundera|1998
The Stand|Stephen King|1978
A Prayer for Owen Meany|John Irving|1989
Where the Wild Things Are|Maurice Sendak|1985
Charlie and the Chocolate Factory|Roald Dahl|1964
The Lorax|Dr. Seuss|1911
The Pillars of the Earth|Ken Follett|1989
The Master and Margarita|Mikhail Bulgakov|1967
The Outsiders|S.E. Hinton|1967
The Hitchhiker's Guide to the Galaxy|Douglas Adams|1979
On the Road|Jack Kerouac|1957
Ulysses|James Joyce|1914
The Sun Also Rises|Ernest Hemingway|1926
All Quiet on the Western Front|Erich Maria Remarque|1956
Beloved|Toni Morrison|1987
The Good Earth|Pearl S. Buck|1931
A Confederacy of Dunces|John Kennedy Toole|1980
Angela's Ashes|Frank McCourt|1996
The Joy Luck Club|Amy Tan|1989
For Whom the Bell Tolls|Ernest Hemingway|1940
The Fountainhead|Ayn Rand|1943
The Sound and the Fury|William Faulkner|1929
The World According to Garp|John Irving|1978
A Clockwork Orange|Anthony Burgess|1962
Little House on the Prairie|Laura Ingalls Wilder|1935
Their Eyes Were Watching God|Zora Neale Hurston|1937
A Farewell to Arms|Ernest Hemingway|1929
Flowers for Algernon|Daniel Keyes|1966
Invisible Man|Ralph Ellison|1952
Where the Red Fern Grows|Wilson Rawls|1961
Mere Christianity|C.S. Lewis|1943
A Game of Thrones|George R.R. Martin|1996
Waiting for Godot|Samuel Beckett|1956
Lonesome Dove|Larry McMurtry|1985
The Things They Carried|Tim O'Brien|1990
The Red Tent|Anita Diamant|1997
Sophie’s Choice|William Styron|1979
To the Lighthouse|Virginia Woolf|1927
Fear and Loathing in Las Vegas: A Savage Journey to the Heart of the American Dream|Hunter S. Thompson|1971
Franny and Zooey|J.D. Salinger|1961
Blindness|José Saramago|2000
Cat’s Cradle|Kurt Vonnegut Jr.|1963
A Portrait of the Artist as a Young Man|James Joyce|1818
Winnie-the-Pooh|A.A. Milne|1925
And Then There Were None|Agatha Christie|1939
`),
  },
  {
    id: 'gr-ya-best',
    from: 'Goodreads',
    title: 'Best Young Adult Books',
    note: 'Goodreads readers’ votes, the top 99 · in vote order',
    kind: 'reader',
    genre: 'ya',
    hue: 215,
    items: L(`
Harry Potter and the Philosopher's Stone|J.K. Rowling|1997
The Lightning Thief|Rick Riordan|2005
The Hunger Games|Suzanne Collins|2008
Twilight|Stephenie Meyer|2005
The Giver|Lois Lowry|1993
The Fault in Our Stars|John Green|2010
City of Bones|Cassandra Clare|2007
Divergent|Veronica Roth|2010
The Book Thief|Markus Zusak|1998
To Kill a Mockingbird|Harper Lee|1960
The Perks of Being a Wallflower|Stephen Chbosky|1999
The Hobbit, or There and Back Again|J.R.R. Tolkien|1966
Holes|Louis Sachar|1998
The Outsiders|S.E. Hinton|1967
The Golden Compass|Philip Pullman|2016
The Host|Stephenie Meyer|2008
Looking for Alaska|John Green|2005
Vampire Academy|Richelle Mead|2007
Eragon|Christopher Paolini|2000
A Wrinkle in Time|Madeleine L'Engle|1962
Uglies|Scott Westerfeld|2005
Clockwork Angel|Cassandra Clare|2010
Ella Enchanted|Gail Carson Levine|1997
Bridge to Terabithia|Katherine Paterson|1972
Little Women|Louisa May Alcott|1848
The Maze Runner|James Dashner|2009
Speak|Laurie Halse Anderson|1999
The Lost Hero|Rick Riordan|2010
Charlotte’s Web|E.B. White|1952
The Little Prince|Antoine de Saint-Exupéry|2003
The Bad Beginning|Lemony Snicket|1999
Graceling|Kristin Cashore|2008
Number the Stars|Lois Lowry|1901
Ender’s Game|Orson Scott Card|1985
Inkheart|Cornelia Funke|2024
Anne of Green Gables|L.M. Montgomery|1908
Charlie and the Chocolate Factory|Roald Dahl|1964
Hush, Hush|Becca Fitzpatrick|2009
Thirteen Reasons Why|Jay Asher|2007
The Secret Garden|Frances Hodgson Burnett|1911
Artemis Fowl|Eoin Colfer|1999
Stargirl|Jerry Spinelli|2000
Island of the Blue Dolphins|Scott O'Dell|1960
Tuck Everlasting|Natalie Babbitt|1975
Lord of the Flies|William Golding|1954
The Sisterhood of the Traveling Pants|Ann Brashares|2001
Coraline|Neil Gaiman|2001
Paper Towns|John Green|2008
Cinder|Marissa Meyer|2011
The Catcher in the Rye|J.D. Salinger|1951
The Angel Experiment|James Patterson|2001
Marked|P.C. Cast|2007
The Phantom Tollbooth|Norton Juster|1961
Hatchet|Gary Paulsen|1986
The Selection|Kiera Cass|2012
Shiver|Maggie Stiefvater|2008
The Princess Bride|William Goldman|1973
The Westing Game|Ellen Raskin|1978
A Little Princess|Frances Hodgson Burnett|1905
Just Listen|Sarah Dessen|2006
Are You There God? It’s Me, Margaret|Judy Blume|1970
Howl's Moving Castle|Diana Wynne Jones|1986
Where the Red Fern Grows|Wilson Rawls|1961
Fallen|Lauren Kate|2009
Matched|Ally Condie|2010
I'd Tell You I Love You, But Then I'd Have to Kill You|Ally Carter|2006
The Truth About Forever|Sarah Dessen|2004
The Curious Incident of the Dog in the Night-Time|Mark Haddon|2002
Princess Academy|Shannon Hale|2005
A Great and Terrible Beauty|Libba Bray|2003
Delirium|Lauren Oliver|2011
Beautiful Creatures|Kami Garcia|2010
Because of Winn-Dixie|Kate DiCamillo|2000
Legend|Marie Lu|2011
Black Beauty|Anna Sewell|1945
Pippi Longstocking|Astrid Lindgren|1968
Alanna: The First Adventure|Tamora Pierce|1954
Watership Down|Richard Adams|1972
The Goose Girl|Shannon Hale|2003
Where the Sidewalk Ends|Shel Silverstein|1974
Sabriel|Garth Nix|1995
The Graveyard Book|Neil Gaiman|2008
Walk Two Moons|Sharon Creech|1994
From the Mixed-up Files of Mrs. Basil E. Frankweiler|E.L. Konigsburg|1967
Go Ask Alice|Beatrice Sparks|1971
Fablehaven|Brandon Mull|2006
Flipped|Wendelin Van Draanen|2001
The Summoning|Kelley Armstrong|2008
The Absolutely True Diary of a Part-Time Indian|Sherman Alexie|2007
The Lovely Bones|Alice Sebold|2000
Among the Hidden|Margaret Peterson Haddix|1998
Evermore|Alyson Noel|2009
Mrs. Frisby and the Rats of NIMH|Robert C. O'Brien|1970
The Princess Diaries|Meg Cabot|2000
The Witch of Blackbird Pond|Elizabeth George Speare|1958
This Lullaby|Sarah Dessen|2002
The House of the Scorpion|Nancy Farmer|2002
Animal Farm|George Orwell|1945
Wicked Lovely|Melissa Marr|2007
`),
  },
  {
    id: 'gr-sff',
    from: 'Goodreads',
    title: 'Best Science Fiction & Fantasy',
    note: 'Goodreads readers’ votes, the top 95 · in vote order',
    kind: 'reader',
    genre: 'scifi',
    hue: 256,
    items: L(`
Ender’s Game|Orson Scott Card|1985
Dune|Frank Herbert|1965
1984|George Orwell|1949
Fahrenheit 451|Ray Bradbury|1953
Brave New World|Aldous Huxley|1932
Foundation|Isaac Asimov|1951
The Hunger Games|Suzanne Collins|2008
A Wrinkle in Time|Madeleine L'Engle|1962
The Ultimate Hitchhiker’s Guide to the Galaxy|Douglas Adams|2012
Slaughterhouse-Five|Kurt Vonnegut Jr.|1956
The Giver|Lois Lowry|1993
Do Androids Dream of Electric Sheep?|Philip K. Dick|1968
Stranger in a Strange Land|Robert A. Heinlein|1961
Hyperion|Dan Simmons|1990
I, Robot|Isaac Asimov|1950
Animal Farm|George Orwell|1945
Neuromancer|William Gibson|1984
The Fellowship of the Ring|J.R.R. Tolkien|1954
The Handmaid's Tale|Margaret Atwood|1985
Speaker for the Dead|Orson Scott Card|1986
The Martian Chronicles|Ray Bradbury|1950
Snow Crash|Neal Stephenson|1992
The Foundation Trilogy|Isaac Asimov|1950
Jurassic Park|Michael Crichton|1990
2001: A Space Odyssey|Arthur C. Clarke|1968
The Lord of the Rings|J.R.R. Tolkien|1954
The Time Machine|H.G. Wells|1895
Starship Troopers|Robert A. Heinlein|1959
The Left Hand of Darkness|Ursula K. Le Guin|1969
Flowers for Algernon|Daniel Keyes|1966
Harry Potter and the Philosopher's Stone|J.K. Rowling|1997
The Name of the Wind|Patrick Rothfuss|2007
The War of the Worlds|H.G. Wells|1946
Ender's Shadow|Orson Scott Card|1999
Ready Player One|Ernest Cline|2008
Cat’s Cradle|Kurt Vonnegut Jr.|1963
The Moon Is a Harsh Mistress|Robert A. Heinlein|1965
Childhood’s End|Arthur C. Clarke|1952
The Forever War|Joe Haldeman|1974
Rendezvous with Rama|Arthur C. Clarke|1973
A Canticle for Leibowitz|Walter M. Miller Jr.|1959
Old Man's War|John Scalzi|2005
The Time Traveler's Wife|Audrey Niffenegger|2003
The Hitchhiker’s Guide to the Galaxy|Douglas Adams|1979
The Host|Stephenie Meyer|2008
Dragonflight|Anne McCaffrey|1968
Ringworld|Larry Niven|1970
Contact|Carl Sagan|1985
Twenty Thousand Leagues Under the Sea|Jules Verne|1946
The Hobbit, or There and Back Again|J.R.R. Tolkien|1966
Frankenstein|Mary Wollstonecraft Shelley|1818
The Sparrow|Mary Doria Russell|1996
The Dispossessed: An Ambiguous Utopia|Ursula K. Le Guin|1974
American Gods|Neil Gaiman|2001
I Am Legend and Other Stories|Richard Matheson|2006
The Diamond Age: Or, a Young Lady's Illustrated Primer|Neal Stephenson|1995
World War Z: An Oral History of the Zombie War|Max Brooks|2006
The Man in the High Castle|Philip K. Dick|1962
Ubik|Philip K. Dick|1969
Never Let Me Go|Kazuo Ishiguro|2005
The Martian|Andy Weir|2011
The Andromeda Strain|Michael Crichton|1969
The Return of the King|J.R.R. Tolkien|1950
The Mote in God's Eye|Larry Niven|1974
Uglies|Scott Westerfeld|2005
The Two Towers|J.R.R. Tolkien|1954
Sheever's Journal, Diary of a Poison Master|K. Ritz|2019
The Stars My Destination|Alfred Bester|1956
Solaris|Stanisław Lem|1961
The Fall of Hyperion|Dan Simmons|1990
Second Foundation|Isaac Asimov|1953
Journey to the Center of the Earth|Jules Verne|2008
Oryx and Crake|Margaret Atwood|2002
The Day of the Triffids|John Wyndham|1951
A Fire Upon the Deep|Vernor Vinge|1992
Doomsday Book|Connie Willis|1992
Red Mars|Kim Stanley Robinson|1992
Timeline|Michael Crichton|1999
The Sirens of Titan|Kurt Vonnegut Jr.|1959
A Game of Thrones|George R.R. Martin|1996
The Illustrated Man|Ray Bradbury|1951
The Caves of Steel|Isaac Asimov|1953
Lord of Light|Roger Zelazny|1967
Foundation and Empire|Isaac Asimov|1945
The Invisible Man|H.G. Wells|1969
Xenocide|Orson Scott Card|1991
The Way of Kings|Brandon Sanderson|2010
Good Omens: The Nice and Accurate Prophecies of Agnes Nutter, Witch|Terry Pratchett|1990
The Lathe of Heaven|Ursula K. Le Guin|1971
The Player of Games|Iain M. Banks|1988
A Scanner Darkly|Philip K. Dick|1977
Anathem|Neal Stephenson|2008
Gateway|Frederik Pohl|1977
Altered Carbon|Richard K. Morgan|2002
To Say Nothing of the Dog|Connie Willis|1997
`),
  },
  {
    id: 'gr-memoirs',
    from: 'Goodreads',
    nonfiction: true,
    title: 'Best Memoir & Biography',
    note: 'Goodreads readers’ votes, the top 83 · in vote order',
    kind: 'reader',
    hue: 297,
    items: L(`
The Diary of a Young Girl|Anne Frank|2001
The Glass Castle|Jeannette Walls|2005
Night|Elie Wiesel|1960
Angela's Ashes|Frank McCourt|1996
Eat, Pray, Love|Elizabeth Gilbert|2001
Tuesdays with Morrie: An Old Man, a Young Man, and Life's Greatest Lesson|Mitch Albom|1994
Into Thin Air: A Personal Account of the Mt. Everest Disaster|Jon Krakauer|1996
Into the Wild|Jon Krakauer|1996
I Know Why the Caged Bird Sings|Maya Angelou|1969
Running with Scissors|Augusten Burroughs|2002
The Autobiography of Malcolm X|Malcolm X|1964
Persepolis: The Story of a Childhood|Marjane Satrapi|2000
Man's Search for Meaning|Viktor E. Frankl|2017
A Child Called "It"|Dave Pelzer|1987
All Creatures Great and Small|James Herriot|1972
The Hiding Place: The Triumphant True Story of Corrie Ten Boom|Corrie ten Boom|1971
Maus I: A Survivor's Tale: My Father Bleeds History|Art Spiegelman|1986
Educated|Tara Westover|2018
Chickens, Mules and Two Old Fools: Tuck into a Slice of Andalucían Life|Victoria Twead|2010
Wild: From Lost to Found on the Pacific Crest Trail|Cheryl Strayed|1767
Me Talk Pretty One Day|David Sedaris|2000
Wild Swans: Three Daughters of China|Jung Chang|1989
The Immortal Life of Henrietta Lacks|Rebecca Skloot|2009
Marley and Me: Life and Love With the World’s Worst Dog|John Grogan|2007
Bossypants|Tina Fey|2011
A Long Way Gone: Memoirs of a Boy Soldier|Ishmael Beah|2007
John Adams|David McCullough|2001
On Writing: A Memoir of the Craft|Stephen King|1999
The Last Lecture|Randy Pausch|2008
The Story of My Life|Helen Keller|1903
Unbroken: A World War II Story of Survival, Resilience and Redemption|Laura Hillenbrand|2010
Infidel|Ayaan Hirsi Ali|2007
Just Kids|Patti Smith|2006
The Complete Maus|Art Spiegelman|1996
Three Cups of Tea: One Man's Mission to Promote Peace ... One School at a Time|Greg Mortenson|2006
Lucky|Alice Sebold|1999
The Color of Water: A Black Man's Tribute to His White Mother|James McBride|1995
The Complete Persepolis|Marjane Satrapi|2023
Mary Edwards Walker: America's Only Female Medal of Honor Recipient|Ammar Habib|2020
Steve Jobs|Walter Isaacson|2011
Reading Lolita in Tehran: A Memoir in Books|Azar Nafisi|2003
Free Country: A Penniless Adventure the Length of Britain|George Mahood|2014
Black Like Me|John Howard Griffin|1960
The Year of Magical Thinking|Joan Didion|2005
Girl, Interrupted|Susanna Kaysen|1993
Midnight in the Garden of Good and Evil|John Berendt|1785
Two Old Fools on a Camel: From Spain to Bahrain and Back Again|Victoria Twead|2012
Dreams from My Father: A Story of Race and Inheritance|Barack Obama|1995
Just Mercy|Bryan Stevenson|1600
Becoming|Michelle Obama|2018
Kitchen Confidential: Adventures in the Culinary Underbelly|Anthony Bourdain|2000
Out of Africa|Isak Dinesen|1937
Cheaper by the Dozen|Frank B. Gilbreth Jr.|1948
Lost in Yaba: Down and Out in Laos|Walt Gleeson|2020
Narrative of the Life of Frederick Douglass|Frederick Douglass|1845
Born a Crime: Stories from a South African Childhood|Trevor Noah|2016
A Walk in the Woods: Rediscovering America on the Appalachian Trail|Bill Bryson|1997
Playing Ball: Life Lessons from My Journey to the Super Bowl and Beyond|Vernon Davis|2024
Born Free: A Lioness of Two Worlds|Joy Adamson|1960
Doing Justice: A Prosecutor's Thoughts on Crime, Punishment, and the Rule of Law|Preet Bharara|2019
I Am Malala: The Story of the Girl Who Stood Up for Education and Was Shot by the Taliban|Malala Yousafzai|2012
West with the Night|Beryl Markham|1942
Without a Doubt|Marcia Clark|1997
Where Law Ends: Inside the Mueller Investigation|Andrew Weissmann|2020
Escape|Carolyn Jessop|2007
A Heartbreaking Work of Staggering Genius|Dave Eggers|2000
One L: The Turbulent True Story of a First Year at Harvard Law School|Scott Turow|1977
A Knock at Midnight: A Story of Hope, Justice, and Freedom|Brittany K. Barnett|2020
"Surely You're Joking, Mr. Feynman!": Adventures of a Curious Character|Richard P. Feynman|1984
The Liars' Club|Mary Karr|1995
The Secret Barrister: Stories of the Law and How It's Broken|The Secret Barrister|2018
The Diving Bell and the Butterfly: A Memoir of Life in Death|Jean-Dominique Bauby|1997
When Truth Is All You Have: A Memoir of Faith, Justice, and Freedom for the Wrongly Convicted|Jim McCloskey|2020
A Civil Action|Jonathan Harr|1995
The Innocent Man: Murder and Injustice in a Small Town|John Grisham|2006
Dry|Augusten Burroughs|2003
The Audacity of Hope: Thoughts on Reclaiming the American Dream|Barack Obama|2006
Fun Home: A Family Tragicomic|Alison Bechdel|2000
'Tis|Frank McCourt|1999
Don't Let's Go to the Dogs Tonight: An African Childhood|Alexandra Fuller|2001
Courtroom 302: A Year Behind the Scenes in an American Criminal Courthouse|Steve Bogira|2005
Sybil|Flora Rheta Schreiber|1973
Seriously Mum, What's an Alpaca?|Alan Parks|2013
`),
  },
  {
    id: 'ml-novels',
    from: 'Modern Library',
    title: '100 Best Novels',
    note: 'The Modern Library board’s ranking of the 20th century’s best English-language novels',
    kind: 'fiction',
    ranked: true,
    hue: 95,
    items: L(`
Ulysses|James Joyce|1922
The Great Gatsby|F. Scott Fitzgerald|1925
A Portrait of the Artist as a Young Man|James Joyce|1916
Lolita|Vladimir Nabokov|1955
Brave New World|Aldous Huxley|1932
The Sound and the Fury|William Faulkner|1929
Catch-22|Joseph Heller|1961
Darkness at Noon|Arthur Koestler|1940
Sons and Lovers|D.H. Lawrence|1913
The Grapes of Wrath|John Steinbeck|1939
Under the Volcano|Malcolm Lowry|1947
The Way of All Flesh|Samuel Butler|1903
1984|George Orwell|1949
I, Claudius|Robert Graves|1934
To the Lighthouse|Virginia Woolf|1927
An American Tragedy|Theodore Dreiser|1925
The Heart Is a Lonely Hunter|Carson McCullers|1940
Slaughterhouse-Five|Kurt Vonnegut|1969
Invisible Man|Ralph Ellison|1952
Native Son|Richard Wright|1940
Henderson the Rain King|Saul Bellow|1959
Appointment in Samarra|John O'Hara|1934
U.S.A.|John Dos Passos|1938
Winesburg, Ohio|Sherwood Anderson|1919
A Passage to India|E.M. Forster|1924
The Wings of the Dove|Henry James|1902
The Ambassadors|Henry James|1903
Tender Is the Night|F. Scott Fitzgerald|1934
Studs Lonigan|James T. Farrell|1935
The Good Soldier|Ford Madox Ford|1915
Animal Farm|George Orwell|1945
The Golden Bowl|Henry James|1904
Sister Carrie|Theodore Dreiser|1900
A Handful of Dust|Evelyn Waugh|1934
As I Lay Dying|William Faulkner|1930
All the King's Men|Robert Penn Warren|1946
The Bridge of San Luis Rey|Thornton Wilder|1927
Howards End|E.M. Forster|1910
Go Tell It on the Mountain|James Baldwin|1953
The Heart of the Matter|Graham Greene|1948
Lord of the Flies|William Golding|1954
Deliverance|James Dickey|1970
A Dance to the Music of Time|Anthony Powell|1951
Point Counter Point|Aldous Huxley|1928
The Sun Also Rises|Ernest Hemingway|1926
The Secret Agent|Joseph Conrad|1907
Nostromo|Joseph Conrad|1904
The Rainbow|D.H. Lawrence|1915
Women in Love|D.H. Lawrence|1920
Tropic of Cancer|Henry Miller|1934
The Naked and the Dead|Norman Mailer|1948
Portnoy's Complaint|Philip Roth|1969
Pale Fire|Vladimir Nabokov|1962
Light in August|William Faulkner|1932
On the Road|Jack Kerouac|1957
The Maltese Falcon|Dashiell Hammett|1930
Parade's End|Ford Madox Ford|1928
The Age of Innocence|Edith Wharton|1920
Zuleika Dobson|Max Beerbohm|1911
The Moviegoer|Walker Percy|1961
Death Comes for the Archbishop|Willa Cather|1927
From Here to Eternity|James Jones|1951
The Wapshot Chronicle|John Cheever|1957
The Catcher in the Rye|J.D. Salinger|1951
A Clockwork Orange|Anthony Burgess|1962
Of Human Bondage|W. Somerset Maugham|1915
Heart of Darkness|Joseph Conrad|1899
Main Street|Sinclair Lewis|1920
The House of Mirth|Edith Wharton|1905
The Alexandria Quartet|Lawrence Durrell|1960
A High Wind in Jamaica|Richard Hughes|1929
A House for Mr. Biswas|V.S. Naipaul|1961
The Day of the Locust|Nathanael West|1939
A Farewell to Arms|Ernest Hemingway|1929
Scoop|Evelyn Waugh|1938
The Prime of Miss Jean Brodie|Muriel Spark|1961
Finnegans Wake|James Joyce|1939
Kim|Rudyard Kipling|1901
A Room with a View|E.M. Forster|1908
Brideshead Revisited|Evelyn Waugh|1945
The Adventures of Augie March|Saul Bellow|1953
Angle of Repose|Wallace Stegner|1971
A Bend in the River|V.S. Naipaul|1979
The Death of the Heart|Elizabeth Bowen|1938
Lord Jim|Joseph Conrad|1900
Ragtime|E.L. Doctorow|1975
The Old Wives' Tale|Arnold Bennett|1908
The Call of the Wild|Jack London|1903
Loving|Henry Green|1945
Midnight's Children|Salman Rushdie|1981
Tobacco Road|Erskine Caldwell|1932
Ironweed|William Kennedy|1983
The Magus|John Fowles|1965
Wide Sargasso Sea|Jean Rhys|1966
Under the Net|Iris Murdoch|1954
Sophie's Choice|William Styron|1979
The Sheltering Sky|Paul Bowles|1949
The Postman Always Rings Twice|James M. Cain|1934
The Ginger Man|J.P. Donleavy|1955
The Magnificent Ambersons|Booth Tarkington|1918
`),
  },
  {
    id: 'ml-nonfiction',
    from: 'Modern Library',
    title: '100 Best Nonfiction',
    note: 'The Modern Library board’s ranking of the 20th century’s best English-language nonfiction',
    kind: 'nonfiction',
    ranked: true,
    hue: 140,
    items: L(`
The Education of Henry Adams|Henry Adams|1918
The Varieties of Religious Experience|William James|1902
Up from Slavery|Booker T. Washington|1901
A Room of One's Own|Virginia Woolf|1929
Silent Spring|Rachel Carson|1962
Selected Essays, 1917–1932|T.S. Eliot|1932
The Double Helix|James D. Watson|1968
Speak, Memory|Vladimir Nabokov|1951
The American Language|H.L. Mencken|1919
The General Theory of Employment, Interest, and Money|John Maynard Keynes|1936
The Lives of a Cell|Lewis Thomas|1974
The Frontier in American History|Frederick Jackson Turner|1920
Black Boy|Richard Wright|1945
Aspects of the Novel|E.M. Forster|1927
The Civil War|Shelby Foote|1958
The Guns of August|Barbara W. Tuchman|1962
The Proper Study of Mankind|Isaiah Berlin|1997
The Nature and Destiny of Man|Reinhold Niebuhr|1941
Notes of a Native Son|James Baldwin|1955
The Autobiography of Alice B. Toklas|Gertrude Stein|1933
The Elements of Style|William Strunk Jr.|1959
An American Dilemma|Gunnar Myrdal|1944
Principia Mathematica|Alfred North Whitehead|1910
The Mismeasure of Man|Stephen Jay Gould|1981
The Mirror and the Lamp|M.H. Abrams|1953
The Art of the Soluble|Peter B. Medawar|1967
The Ants|Bert Hölldobler|1990
A Theory of Justice|John Rawls|1971
Art and Illusion|E.H. Gombrich|1960
The Making of the English Working Class|E.P. Thompson|1963
The Souls of Black Folk|W.E.B. Du Bois|1903
Principia Ethica|G.E. Moore|1903
Philosophy and Civilization|John Dewey|1931
On Growth and Form|D'Arcy Wentworth Thompson|1917
Ideas and Opinions|Albert Einstein|1954
The Age of Jackson|Arthur M. Schlesinger Jr.|1945
The Making of the Atomic Bomb|Richard Rhodes|1986
Black Lamb and Grey Falcon|Rebecca West|1941
Autobiographies|W.B. Yeats|1938
Science and Civilisation in China|Joseph Needham|1954
Goodbye to All That|Robert Graves|1929
Homage to Catalonia|George Orwell|1938
The Autobiography of Mark Twain|Mark Twain|1924
Children of Crisis|Robert Coles|1967
A Study of History|Arnold J. Toynbee|1934
The Affluent Society|John Kenneth Galbraith|1958
Present at the Creation|Dean Acheson|1969
The Great Bridge|David McCullough|1972
Patriotic Gore|Edmund Wilson|1962
Samuel Johnson|Walter Jackson Bate|1977
The Autobiography of Malcolm X|Malcolm X|1965
The Right Stuff|Tom Wolfe|1979
Eminent Victorians|Lytton Strachey|1918
Working|Studs Terkel|1974
Darkness Visible|William Styron|1990
The Liberal Imagination|Lionel Trilling|1950
The Second World War|Winston Churchill|1948
Out of Africa|Isak Dinesen|1937
Jefferson and His Time|Dumas Malone|1948
In the American Grain|William Carlos Williams|1925
Cadillac Desert|Marc Reisner|1986
The House of Morgan|Ron Chernow|1990
The Sweet Science|A.J. Liebling|1956
The Open Society and Its Enemies|Karl Popper|1945
The Art of Memory|Frances A. Yates|1966
Religion and the Rise of Capitalism|R.H. Tawney|1926
A Preface to Morals|Walter Lippmann|1929
The Gate of Heavenly Peace|Jonathan D. Spence|1981
The Structure of Scientific Revolutions|Thomas S. Kuhn|1962
The Strange Career of Jim Crow|C. Vann Woodward|1955
The Rise of the West|William H. McNeill|1963
The Gnostic Gospels|Elaine Pagels|1979
James Joyce|Richard Ellmann|1959
Florence Nightingale|Cecil Woodham-Smith|1950
The Great War and Modern Memory|Paul Fussell|1975
The City in History|Lewis Mumford|1961
Battle Cry of Freedom|James M. McPherson|1988
Why We Can't Wait|Martin Luther King Jr.|1964
The Rise of Theodore Roosevelt|Edmund Morris|1979
Studies in Iconology|Erwin Panofsky|1939
The Face of Battle|John Keegan|1976
The Strange Death of Liberal England|George Dangerfield|1935
Vermeer|Lawrence Gowing|1952
A Bright Shining Lie|Neil Sheehan|1988
West with the Night|Beryl Markham|1942
This Boy's Life|Tobias Wolff|1989
A Mathematician's Apology|G.H. Hardy|1940
Six Easy Pieces|Richard P. Feynman|1994
Pilgrim at Tinker Creek|Annie Dillard|1974
The Golden Bough|James George Frazer|1890
Shadow and Act|Ralph Ellison|1964
The Power Broker|Robert A. Caro|1974
The American Political Tradition|Richard Hofstadter|1948
The Contours of American History|William Appleman Williams|1961
The Promise of American Life|Herbert Croly|1909
In Cold Blood|Truman Capote|1966
The Journalist and the Murderer|Janet Malcolm|1990
The Taming of Chance|Ian Hacking|1990
Operating Instructions|Anne Lamott|1993
Melbourne|David Cecil|1965
`),
  },
  {
    id: 'bigread',
    from: 'BBC',
    title: 'The Big Read',
    note: 'The UK’s best-loved novels, voted by three-quarters of a million readers (2003)',
    kind: 'fiction',
    ranked: true,
    hue: 215,
    items: L(`
The Lord of the Rings|J.R.R. Tolkien|1954
Pride and Prejudice|Jane Austen|1813
His Dark Materials|Philip Pullman|1995
The Hitchhiker's Guide to the Galaxy|Douglas Adams|1979
Harry Potter and the Goblet of Fire|J.K. Rowling|2000
To Kill a Mockingbird|Harper Lee|1960
Winnie-the-Pooh|A.A. Milne|1926
1984|George Orwell|1949
The Lion, the Witch and the Wardrobe|C.S. Lewis|1950
Jane Eyre|Charlotte Brontë|1847
Catch-22|Joseph Heller|1961
Wuthering Heights|Emily Brontë|1847
Birdsong|Sebastian Faulks|1993
Rebecca|Daphne du Maurier|1938
The Catcher in the Rye|J.D. Salinger|1951
The Wind in the Willows|Kenneth Grahame|1908
Great Expectations|Charles Dickens|1861
Little Women|Louisa May Alcott|1868
Captain Corelli's Mandolin|Louis de Bernières|1994
War and Peace|Leo Tolstoy|1869
Gone with the Wind|Margaret Mitchell|1936
Harry Potter and the Philosopher's Stone|J.K. Rowling|1997
Harry Potter and the Chamber of Secrets|J.K. Rowling|1998
Harry Potter and the Prisoner of Azkaban|J.K. Rowling|1999
The Hobbit|J.R.R. Tolkien|1937
Tess of the d'Urbervilles|Thomas Hardy|1891
Middlemarch|George Eliot|1871
A Prayer for Owen Meany|John Irving|1989
The Grapes of Wrath|John Steinbeck|1939
Alice's Adventures in Wonderland|Lewis Carroll|1865
The Story of Tracy Beaker|Jacqueline Wilson|1991
One Hundred Years of Solitude|Gabriel García Márquez|1967
The Pillars of the Earth|Ken Follett|1989
David Copperfield|Charles Dickens|1850
Charlie and the Chocolate Factory|Roald Dahl|1964
Treasure Island|Robert Louis Stevenson|1883
A Town Like Alice|Nevil Shute|1950
Persuasion|Jane Austen|1817
Dune|Frank Herbert|1965
Emma|Jane Austen|1815
Anne of Green Gables|L.M. Montgomery|1908
Watership Down|Richard Adams|1972
The Great Gatsby|F. Scott Fitzgerald|1925
The Count of Monte Cristo|Alexandre Dumas|1844
Brideshead Revisited|Evelyn Waugh|1945
Animal Farm|George Orwell|1945
A Christmas Carol|Charles Dickens|1843
Far from the Madding Crowd|Thomas Hardy|1874
Goodnight Mister Tom|Michelle Magorian|1981
The Shell Seekers|Rosamunde Pilcher|1987
The Secret Garden|Frances Hodgson Burnett|1911
Of Mice and Men|John Steinbeck|1937
The Stand|Stephen King|1978
Anna Karenina|Leo Tolstoy|1878
A Suitable Boy|Vikram Seth|1993
The BFG|Roald Dahl|1982
Swallows and Amazons|Arthur Ransome|1930
Black Beauty|Anna Sewell|1877
Artemis Fowl|Eoin Colfer|2001
Crime and Punishment|Fyodor Dostoevsky|1866
Noughts & Crosses|Malorie Blackman|2001
Memoirs of a Geisha|Arthur Golden|1997
A Tale of Two Cities|Charles Dickens|1859
The Thorn Birds|Colleen McCullough|1977
Mort|Terry Pratchett|1987
The Magic Faraway Tree|Enid Blyton|1943
The Magus|John Fowles|1965
Good Omens|Terry Pratchett|1990
Guards! Guards!|Terry Pratchett|1989
Lord of the Flies|William Golding|1954
Perfume|Patrick Süskind|1985
The Ragged Trousered Philanthropists|Robert Tressell|1914
Night Watch|Terry Pratchett|2002
Matilda|Roald Dahl|1988
Bridget Jones's Diary|Helen Fielding|1996
The Secret History|Donna Tartt|1992
The Woman in White|Wilkie Collins|1859
Ulysses|James Joyce|1922
Bleak House|Charles Dickens|1853
Double Act|Jacqueline Wilson|1995
The Twits|Roald Dahl|1980
I Capture the Castle|Dodie Smith|1948
Holes|Louis Sachar|1998
Gormenghast|Mervyn Peake|1950
The God of Small Things|Arundhati Roy|1997
Vicky Angel|Jacqueline Wilson|2000
Brave New World|Aldous Huxley|1932
Cold Comfort Farm|Stella Gibbons|1932
Magician|Raymond E. Feist|1982
On the Road|Jack Kerouac|1957
The Godfather|Mario Puzo|1969
The Clan of the Cave Bear|Jean M. Auel|1980
The Colour of Magic|Terry Pratchett|1983
The Alchemist|Paulo Coelho|1988
Katherine|Anya Seton|1954
Kane and Abel|Jeffrey Archer|1979
Love in the Time of Cholera|Gabriel García Márquez|1985
Girls in Love|Jacqueline Wilson|1997
The Princess Diaries|Meg Cabot|2000
Midnight's Children|Salman Rushdie|1981
`),
  },
  {
    id: 'gr-fiction',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Fiction',
    note: 'Goodreads Choice Awards, readers’ vote for fiction · every winner since 2011 · newest first',
    kind: 'prize',
    hue: 200,
    items: L(`
My Friends|Fredrik Backman|2025
The Wedding People|Alison Espach|2024
Yellowface|R.F. Kuang|2023
Tomorrow, and Tomorrow, and Tomorrow|Gabrielle Zevin|2022
Beautiful World, Where Are You|Sally Rooney|2021
The Midnight Library|Matt Haig|2020
The Testaments|Margaret Atwood|2019
Still Me|Jojo Moyes|2018
Little Fires Everywhere|Celeste Ng|2017
Truly Madly Guilty|Liane Moriarty|2016
Go Set a Watchman|Harper Lee|2015
Landline|Rainbow Rowell|2014
And the Mountains Echoed|Khaled Hosseini|2013
The Casual Vacancy|J. K. Rowling|2012
1Q84|Haruki Murakami|2011
`),
  },
  {
    id: 'gr-mystery',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Mystery & Thriller',
    note: 'Goodreads Choice Awards, readers’ vote for mystery & thriller · every winner since 2011 · newest first',
    kind: 'prize',
    genre: 'mystery',
    hue: 213,
    items: L(`
Not Quite Dead Yet|Holly Jackson|2025
The God of the Woods|Liz Moore|2024
The Housemaid's Secret|Freida McFadden|2023
The Maid|Nita Prose|2022
The Last Thing He Told Me|Laura Dave|2021
The Guest List|Lucy Foley|2020
The Silent Patient|Alex Michaelides|2019
The Outsider|Stephen King|2018
Into the Water|Paula Hawkins|2017
End of Watch|Stephen King|2016
The Girl on the Train|Paula Hawkins|2015
Mr. Mercedes|Stephen King|2014
Inferno|Dan Brown|2013
Gone Girl|Gillian Flynn|2012
Smokin' Seventeen|Janet Evanovich|2011
`),
  },
  {
    id: 'gr-historical',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Historical Fiction',
    note: 'Goodreads Choice Awards, readers’ vote for historical fiction · every winner since 2011 · newest first',
    kind: 'prize',
    hue: 226,
    items: L(`
Atmosphere|Taylor Jenkins Reid|2025
The Women|Kristin Hannah|2024
Weyward|Emilia Hart|2023
Carrie Soto Is Back|Taylor Jenkins Reid|2022
Malibu Rising|Taylor Jenkins Reid|2021
The Vanishing Half|Brit Bennett|2020
Daisy Jones & The Six|Taylor Jenkins Reid|2019
The Great Alone|Kristin Hannah|2018
Before We Were Yours|Lisa Wingate|2017
The Underground Railroad|Colson Whitehead|2016
The Nightingale|Kristin Hannah|2015
All the Light We Cannot See|Anthony Doerr|2014
Life After Life|Kate Atkinson|2013
The Light Between Oceans|M. L. Stedman|2012
The Paris Wife|Paula McLain|2011
`),
  },
  {
    id: 'gr-fantasy',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Fantasy',
    note: 'Goodreads Choice Awards, readers’ vote for fantasy (and Romantasy since 2023) · every winner since 2011 · newest first',
    kind: 'prize',
    genre: 'scifi',
    hue: 239,
    items: L(`
Onyx Storm|Rebecca Yarros|2025
Bury Our Bones in the Midnight Soil|V. E. Schwab|2025
House of Flame and Shadow|Sarah J. Maas|2024
Somewhere Beyond the Sea|T. J. Klune|2024
Fourth Wing|Rebecca Yarros|2023
Hell Bent|Leigh Bardugo|2023
House of Sky and Breath|Sarah J. Maas|2022
A Court of Silver Flames|Sarah J. Maas|2021
House of Earth and Blood|Sarah J. Maas|2020
Ninth House|Leigh Bardugo|2019
Circe|Madeline Miller|2018
Fantastic Beasts and Where to Find Them: The Original Screenplay|J.K. Rowling|2017
Harry Potter and the Cursed Child: Parts One and Two|J.K. Rowling|2016
Trigger Warning: Short Fictions and Disturbances|Neil Gaiman|2015
The Book of Life|Deborah Harkness|2014
The Ocean at the End of the Lane|Neil Gaiman|2013
The Wind Through the Keyhole|Stephen King|2012
A Dance with Dragons|George R. R. Martin|2011
`),
  },
  {
    id: 'gr-scifi',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Science Fiction',
    note: 'Goodreads Choice Awards, readers’ vote for science fiction · every winner since 2011 · newest first',
    kind: 'prize',
    genre: 'scifi',
    hue: 252,
    items: L(`
The Compound|Aisling Rawle|2025
The Ministry of Time|Kaliane Bradley|2024
In the Lives of Puppets|T. J. Klune|2023
Sea of Tranquility|Emily St. John Mandel|2022
Project Hail Mary|Andy Weir|2021
To Sleep in a Sea of Stars|Christopher Paolini|2020
Recursion|Blake Crouch|2019
Vengeful|V.E. Schwab|2018
Artemis|Andy Weir|2017
Morning Star|Pierce Brown|2016
Golden Son|Pierce Brown|2015
The Martian|Andy Weir|2014
MaddAddam|Margaret Atwood|2013
The Long Earth|Terry Pratchett|2012
11/22/63|Stephen King|2011
`),
  },
  {
    id: 'gr-romance',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Romance',
    note: 'Goodreads Choice Awards, readers’ vote for romance · every winner since 2011 · newest first',
    kind: 'prize',
    hue: 265,
    items: L(`
Great Big Beautiful Life|Emily Henry|2025
Funny Story|Emily Henry|2024
Happy Place|Emily Henry|2023
Book Lovers|Emily Henry|2022
People We Meet on Vacation|Emily Henry|2021
From Blood and Ash|Jennifer L. Armentrout|2020
Red, White & Royal Blue|Casey McQuiston|2019
The Kiss Quotient|Helen Hoang|2018
Without Merit|Colleen Hoover|2017
It Ends with Us|Colleen Hoover|2016
Confess|Colleen Hoover|2015
Written in My Own Heart's Blood|Diana Gabaldon|2014
Lover at Last|J. R. Ward|2013
Fifty Shades Freed|E. L. James|2012
Lover Unleashed|J. R. Ward|2011
`),
  },
  {
    id: 'gr-horror',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Horror',
    note: 'Goodreads Choice Awards, readers’ vote for horror · every winner since 2011 · newest first',
    kind: 'prize',
    hue: 278,
    items: L(`
Witchcraft for Wayward Girls|Grady Hendrix|2025
You Like It Darker|Stephen King|2024
Holly|Stephen King|2023
Hidden Pictures|Jason Rekulak|2022
The Final Girl Support Group|Grady Hendrix|2021
Mexican Gothic|Silvia Moreno-Garcia|2020
The Institute|Stephen King|2019
Elevation|Stephen King|2018
Sleeping Beauties|Stephen King|2017
The Fireman|Joe Hill|2016
Saint Odd|Dean Koontz|2015
Prince Lestat|Anne Rice|2014
Doctor Sleep|Stephen King|2013
The Twelve|Justin Cronin|2012
Graveminder|Melissa Marr|2011
`),
  },
  {
    id: 'gr-debut',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Debut Novel',
    note: 'Goodreads Choice Awards, readers’ vote for debut novel · every winner since 2011 · newest first',
    kind: 'prize',
    hue: 291,
    items: L(`
Alchemised|SenLinYu|2025
How to End a Love Story|Yulin Kuang|2024
Weyward|Emilia Hart|2023
Lessons in Chemistry|Bonnie Garmus|2022
The Spanish Love Deception|Elena Armas|2021
Such a Fun Age|Kiley Reid|2020
Red, White & Royal Blue|Casey McQuiston|2019
Children of Blood and Bone|Tomi Adeyemi|2018
The Hate U Give|Angie Thomas|2017
Rebel of the Sands|Alwyn Hamilton|2016
Red Queen|Victoria Aveyard|2015
Red Rising|Pierce Brown|2014
Tangled|Emma Chase|2013
`),
  },
  {
    id: 'gr-ya',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Young Adult',
    note: 'Goodreads Choice Awards, readers’ vote for young adult (Young Adult Fiction and Fantasy) · every winner since 2011 · newest first',
    kind: 'prize',
    genre: 'ya',
    hue: 304,
    items: L(`
Sunrise on the Reaping|Suzanne Collins|2025
Fake Skating|Lynn Painter|2025
Ruthless Vows|Rebecca Ross|2024
Heartstopper: Volume Five|Alice Oseman|2024
Divine Rivals|Rebecca Ross|2023
Check & Mate|Ali Hazelwood|2023
The Final Gambit|Jennifer Lynn Barnes|2022
Gallant|V. E. Schwab|2022
Firekeeper's Daughter|Angeline Boulley|2021
Rule of Wolves|Leigh Bardugo|2021
Clap When You Land|Elizabeth Acevedo|2020
The Queen of Nothing|Holly Black|2020
Five Feet Apart|Rachael Lippincott|2019
The Wicked King|Holly Black|2019
Leah on the Offbeat|Becky Albertalli|2018
Kingdom of Ash|Sarah J. Maas|2018
The Hate U Give|Angie Thomas|2017
A Court of Wings and Ruin|Sarah J. Maas|2017
Salt to the Sea|Ruta Sepetys|2016
A Court of Mist and Fury|Sarah J. Maas|2016
All the Bright Places|Jennifer Niven|2015
Queen of Shadows|Sarah J. Maas|2015
We Were Liars|E. Lockhart|2014
City of Heavenly Fire|Cassandra Clare|2014
Eleanor & Park|Rainbow Rowell|2013
Allegiant|Veronica Roth|2013
The Fault in Our Stars|John Green|2012
Insurgent|Veronica Roth|2012
Where She Went|Gayle Forman|2011
Divergent|Veronica Roth|2011
`),
  },
  {
    id: 'gr-nonfiction',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Nonfiction',
    note: 'Goodreads Choice Awards, readers’ vote for nonfiction · every winner since 2011 · newest first',
    kind: 'prize',
    nonfiction: true,
    hue: 317,
    items: L(`
Everything Is Tuberculosis: The History and Persistence of Our Deadliest Infection|John Green|2025
The Anxious Generation: How the Great Rewiring of Childhood Caused an Epidemic of Mental Illness|Jonathan Haidt|2024
Poverty, by America|Matthew Desmond|2023
Atlas of the Heart: Mapping Meaningful Connection and the Language of Human Experience|Brené Brown|2022
The Anthropocene Reviewed: Essays on a Human-Centered Planet|John Green|2021
Stamped: Racism, Antiracism, and You|Jason Reynolds|2020
Girl, Stop Apologizing: A Shame-Free Plan for Embracing and Achieving Your Goals|Rachel Hollis|2019
I'll Be Gone in the Dark|Michelle McNamara|2018
How to Be a Bawse: A Guide to Conquering Life|Lilly Singh|2017
Hamilton: The Revolution|Lin-Manuel Miranda|2016
Modern Romance|Aziz Ansari|2015
The Opposite of Loneliness: Essays and Stories|Marina Keegan|2014
The Autistic Brain: Thinking Across the Spectrum|Temple Grandin|2013
Quiet: The Power of Introverts in a World That Can't Stop Talking|Susan Cain|2012
The Geeks Shall Inherit the Earth: Popularity, Quirk Theory and Why Outsiders Thrive After High School|Alexandra Robbins|2011
`),
  },
  {
    id: 'gr-memoir',
    from: 'Goodreads Choice',
    title: 'Choice Awards: Memoir',
    note: 'Goodreads Choice Awards, readers’ vote for memoir · every winner since 2011 · newest first',
    kind: 'prize',
    nonfiction: true,
    hue: 330,
    items: L(`
The House of My Mother: A Daughter's Quest for Freedom|Shari Franke|2025
The Third Gilmore Girl: A Memoir|Kelly Bishop|2024
The Woman in Me|Britney Spears|2023
I'm Glad My Mom Died|Jennette McCurdy|2022
Crying in H Mart|Michelle Zauner|2021
A Promised Land|Barack Obama|2020
Over the Top: A Raw Journey to Self-Love|Jonathan Van Ness|2019
Educated|Tara Westover|2018
What Happened|Hillary Rodham Clinton|2017
When Breath Becomes Air|Paul Kalanithi|2016
A Work in Progress|Connor Franta|2015
This Star Won't Go Out: The Life and Words of Esther Grace Earl|Esther Earl|2014
I Am Malala: The Story of the Girl Who Stood Up for Education and Was Shot by the Taliban|Malala Yousafzai|2013
Wild: From Lost to Found on the Pacific Crest Trail|Cheryl Strayed|2012
Two Kisses for Maddy: A Memoir of Loss and Love|Matthew Logelin|2011
`),
  },
  {
    id: 'gr-history',
    from: 'Goodreads Choice',
    title: 'Choice Awards: History & Biography',
    note: 'Goodreads Choice Awards, readers’ vote for history & biography · every winner since 2011 · newest first',
    kind: 'prize',
    nonfiction: true,
    hue: 343,
    items: L(`
How to Kill a Witch: The Patriarchy's Guide to Silencing Women|Zoe Venditozzi|2025
The Bookshop: A History of the American Bookstore|Evan Friss|2024
The Wager: A Tale of Shipwreck, Mutiny and Murder|David Grann|2023
Bad Gays: A Homosexual History|Huw Lemmey|2022
Empire of Pain: The Secret History of the Sackler Dynasty|Patrick Radden Keefe|2021
Caste: The Origins of Our Discontents|Isabel Wilkerson|2020
The Five: The Untold Lives of the Women Killed by Jack the Ripper|Hallie Rubenhold|2019
The Good Neighbor: The Life and Work of Fred Rogers|Maxwell King|2018
The Radium Girls: The Dark Story of America's Shining Women|Kate Moore|2017
Leonard: My Fifty-Year Friendship with a Remarkable Man|William Shatner|2016
Dead Wake: The Last Crossing of the Lusitania|Erik Larson|2015
The Romanov Sisters: The Lost Lives of the Daughters of Nicholas and Alexandra|Helen Rappaport|2014
Jim Henson: The Biography|Brian Jay Jones|2013
Elizabeth the Queen: The Life of a Modern Monarch|Sally Bedell Smith|2012
Steve Jobs|Walter Isaacson|2011
`),
  },
  {
    id: 'gr-popular',
    from: 'Goodreads',
    title: 'Most popular, year by year',
    note: 'The 15 books published each year that Goodreads readers shelved most, 2010–2026 · newest first',
    kind: 'prize',
    hue: 170,
    items: L(`
Yesteryear|Caro Claire Burke|2026
The Calamity Club|Kathryn Stockett|2026
Dear Debbie|Freida McFadden|2026
My Husband's Wife|Alice Feeney|2026
A Court of Splintered Harmony|Sarah J. Maas|2026
Threshing Day|Rebecca Yarros|2026
Strangers: A Memoir of Marriage|Belle Burden|2026
Whistler|Ann Patchett|2026
The Night We Met|Abby Jimenez|2026
The Witch|Freida McFadden|2026
The Divorce|Freida McFadden|2026
Our Perfect Storm|Carley Fortune|2026
This Book Made Me Think of You|Libby Page|2026
This Story Might Save Your Life|Tiffany Crum|2026
It's Not Her|Mary Kubica|2026
Onyx Storm|Rebecca Yarros|2025
Sunrise on the Reaping|Suzanne Collins|2025
Atmosphere|Taylor Jenkins Reid|2025
The Correspondent|Virginia Evans|2025
Great Big Beautiful Life|Emily Henry|2025
My Friends|Fredrik Backman|2025
Wild Dark Shore|Charlotte McConaghy|2025
Broken Country|Clare Leslie Hall|2025
Alchemised|SenLinYu|2025
The Tenant|Freida McFadden|2025
Say You'll Remember Me|Abby Jimenez|2025
The Crash|Freida McFadden|2025
One Golden Summer|Carley Fortune|2025
Mad Mabel|Sally Hepworth|2025
Heart the Lover|Lily King|2025
The Women|Kristin Hannah|2024
The Wedding People|Alison Espach|2024
Funny Story|Emily Henry|2024
The God of the Woods|Liz Moore|2024
Just for the Summer|Abby Jimenez|2024
The Housemaid is Watching|Freida McFadden|2024
Quicksilver|Callie Hart|2024
The Boyfriend|Freida McFadden|2024
The Teacher|Freida McFadden|2024
House of Flame and Shadow|Sarah J. Maas|2024
First Lie Wins|Ashley Elston|2024
Lights Out|Navessa Allen|2024
Bride|Ali Hazelwood|2024
James|Percival Everett|2024
When the Moon Hatched|Sarah A. Parker|2024
Fourth Wing|Rebecca Yarros|2023
Iron Flame|Rebecca Yarros|2023
The Housemaid's Secret|Freida McFadden|2023
Happy Place|Emily Henry|2023
Powerless|Lauren Roberts|2023
Yellowface|R.F. Kuang|2023
None of This Is True|Lisa Jewell|2023
Divine Rivals|Rebecca Ross|2023
Yours Truly|Abby Jimenez|2023
Theo of Golden|Allen Levi|2023
The Seven Year Slip|Ashley Poston|2023
The Only One Left|Riley Sager|2023
Love, Theoretically|Ali Hazelwood|2023
The Frozen River|Ariel Lawhon|2023
Butcher & Blackbird|Brynne Weaver|2023
The Housemaid|Freida McFadden|2022
It Starts with Us|Colleen Hoover|2022
Lessons in Chemistry|Bonnie Garmus|2022
Reminders of Him|Colleen Hoover|2022
Book Lovers|Emily Henry|2022
Tomorrow, and Tomorrow, and Tomorrow|Gabrielle Zevin|2022
I'm Glad My Mom Died|Jennette McCurdy|2022
Remarkably Bright Creatures|Shelby Van Pelt|2022
Never Lie|Freida McFadden|2022
Things We Never Got Over|Lucy Score|2022
Icebreaker|Hannah Grace|2022
Every Summer After|Carley Fortune|2022
The Inmate|Freida McFadden|2022
Demon Copperhead|Barbara Kingsolver|2022
House of Sky and Breath|Sarah J. Maas|2022
The Love Hypothesis|Ali Hazelwood|2021
A Court of Silver Flames|Sarah J. Maas|2021
People We Meet on Vacation|Emily Henry|2021
Project Hail Mary|Andy Weir|2021
Twisted Love|Ana Huang|2021
Malibu Rising|Taylor Jenkins Reid|2021
The Last Thing He Told Me|Laura Dave|2021
The Four Winds|Kristin Hannah|2021
Once Upon a Broken Heart|Stephanie Garber|2021
Haunting Adeline|H.D. Carlton|2021
Twisted Games|Ana Huang|2021
Better than the Movies|Lynn Painter|2021
Rock Paper Scissors|Alice Feeney|2021
The Spanish Love Deception|Elena Armas|2021
Local Woman Missing|Mary Kubica|2021
The Midnight Library|Matt Haig|2020
The Invisible Life of Addie LaRue|V.E. Schwab|2020
Beach Read|Emily Henry|2020
The Guest List|Lucy Foley|2020
House of Earth and Blood|Sarah J. Maas|2020
The House in the Cerulean Sea|T.J. Klune|2020
The Ballad of Songbirds and Snakes|Suzanne Collins|2020
The Inheritance Games|Jennifer Lynn Barnes|2020
The Perfect Marriage|Jeneva Rose|2020
From Blood and Ash|Jennifer L. Armentrout|2020
The Vanishing Half|Brit Bennett|2020
The Thursday Murder Club|Richard Osman|2020
Dungeon Crawler Carl|Matt Dinniman|2020
Piranesi|Susanna Clarke|2020
Good Girl, Bad Blood|Holly Jackson|2020
The Silent Patient|Alex Michaelides|2019
A Good Girl's Guide to Murder|Holly Jackson|2019
Daisy Jones & The Six|Taylor Jenkins Reid|2019
Red, White & Royal Blue|Casey McQuiston|2019
The Unhoneymooners|Christina Lauren|2019
The Wicked King|Holly Black|2019
Regretting You|Colleen Hoover|2019
Anxious People|Fredrik Backman|2019
The Queen of Nothing|Holly Black|2019
The Last Letter|Rebecca Yarros|2019
Ninth House|Leigh Bardugo|2019
On Earth We're Briefly Gorgeous|Ocean Vuong|2019
The Awakening|Caroline Peckham|2019
Such a Fun Age|Kiley Reid|2019
The Family Upstairs|Lisa Jewell|2019
Verity|Colleen Hoover|2018
Where the Crawdads Sing|Delia Owens|2018
The Cruel Prince|Holly Black|2018
A Court of Frost and Starlight|Sarah J. Maas|2018
Educated|Tara Westover|2018
Normal People|Sally Rooney|2018
Atomic Habits: An Easy & Proven Way to Build Good Habits & Break Bad Ones|James Clear|2018
Circe|Madeline Miller|2018
The Great Alone|Kristin Hannah|2018
Becoming|Michelle Obama|2018
The Tattooist of Auschwitz|Heather Morris|2018
Kingdom of Ash|Sarah J. Maas|2018
The Woman in the Window|A.J. Finn|2018
Love and Other Words|Christina Lauren|2018
The Poppy War|R.F. Kuang|2018
The Seven Husbands of Evelyn Hugo|Taylor Jenkins Reid|2017
A Court of Wings and Ruin|Sarah J. Maas|2017
Little Fires Everywhere|Celeste Ng|2017
Eleanor Oliphant Is Completely Fine|Gail Honeyman|2017
Tower of Dawn|Sarah J. Maas|2017
The Hate U Give|Angie Thomas|2017
One of Us Is Lying|Karen M. McManus|2017
Then She Was Gone|Lisa Jewell|2017
They Both Die at the End|Adam Silvera|2017
Pachinko|Min Jin Lee|2017
Before We Were Yours|Lisa Wingate|2017
The Alice Network|Kate Quinn|2017
If We Were Villains|M.L. Rio|2017
Turtles All the Way Down|John Green|2017
Conversations with Friends|Sally Rooney|2017
It Ends with Us|Colleen Hoover|2016
A Court of Mist and Fury|Sarah J. Maas|2016
The Subtle Art of Not Giving a F*ck: A Counterintuitive Approach to Living a Good Life|Mark Manson|2016
Empire of Storms|Sarah J. Maas|2016
Caraval|Stephanie Garber|2016
Harry Potter and the Cursed Child: Parts One and Two|John Tiffany|2016
Dark Matter|Blake Crouch|2016
The Hating Game|Sally Thorne|2016
When Breath Becomes Air|Paul Kalanithi|2016
A Gentleman in Moscow|Amor Towles|2016
Behind Closed Doors|B.A. Paris|2016
Born a Crime: Stories from a South African Childhood|Trevor Noah|2016
The Woman in Cabin 10|Ruth Ware|2016
Crooked Kingdom|Leigh Bardugo|2016
One True Loves|Taylor Jenkins Reid|2016
A Court of Thorns and Roses|Sarah J. Maas|2015
The Girl on the Train|Paula Hawkins|2015
The Nightingale|Kristin Hannah|2015
A Little Life|Hanya Yanagihara|2015
Six of Crows|Leigh Bardugo|2015
Queen of Shadows|Sarah J. Maas|2015
The Deal|Elle Kennedy|2015
Red Queen|Victoria Aveyard|2015
November 9|Colleen Hoover|2015
Pretty Girls|Karin Slaughter|2015
Before the Coffee Gets Cold|Toshikazu Kawaguchi|2015
The Mistake|Elle Kennedy|2015
All the Bright Places|Jennifer Niven|2015
A Darker Shade of Magic|V.E. Schwab|2015
Everything, Everything|Nicola Yoon|2015
All the Light We Cannot See|Anthony Doerr|2014
Ugly Love|Colleen Hoover|2014
Heir of Fire|Sarah J. Maas|2014
We Were Liars|E. Lockhart|2014
Red Rising|Pierce Brown|2014
The Assassin's Blade|Sarah J. Maas|2014
Big Little Lies|Liane Moriarty|2014
To All the Boys I've Loved Before|Jenny Han|2014
Milk and honey|Rupi Kaur|2014
Archer's Voice|Mia Sheridan|2014
Station Eleven|Emily St. John Mandel|2014
Maybe Someday|Colleen Hoover|2014
Everything I Never Told You|Celeste Ng|2014
The Body Keeps the Score: Brain, Mind, and Body in the Healing of Trauma|Bessel van der Kolk|2014
The One|Kiera Cass|2014
Crown of Midnight|Sarah J. Maas|2013
The Goldfinch|Donna Tartt|2013
Allegiant|Veronica Roth|2013
Fangirl|Rainbow Rowell|2013
Unravel Me|Tahereh Mafi|2013
The Elite|Kiera Cass|2013
If He Had Been With Me|Laura Nowlin|2013
The Ocean at the End of the Lane|Neil Gaiman|2013
The Husband's Secret|Liane Moriarty|2013
Siege and Storm|Leigh Bardugo|2013
The Cuckoo's Calling|Robert Galbraith|2013
Inferno|Dan Brown|2013
Vicious|V.E. Schwab|2013
Crazy Rich Asians|Kevin Kwan|2013
The Rosie Project|Graeme Simsion|2013
The Fault in Our Stars|John Green|2012
Gone Girl|Gillian Flynn|2012
Throne of Glass|Sarah J. Maas|2012
Me Before You|Jojo Moyes|2012
The Selection|Kiera Cass|2012
Insurgent|Veronica Roth|2012
Shadow and Bone|Leigh Bardugo|2012
Eleanor & Park|Rainbow Rowell|2012
A Man Called Ove|Fredrik Backman|2012
Night|Elie Wiesel|2012
Cinder|Marissa Meyer|2012
Wonder|R.J. Palacio|2012
The Power of Habit: Why We Do What We Do in Life and Business|Charles Duhigg|2012
I Am Malala: The Story of the Girl Who Stood Up for Education and Was Shot by the Taliban|Malala Yousafzai|2012
Wild: From Lost to Found on the Pacific Crest Trail|Cheryl Strayed|2012
Divergent|Veronica Roth|2011
The Song of Achilles|Madeline Miller|2011
Fifty Shades of Grey|E.L. James|2011
Sapiens: A Brief History of Humankind|Yuval Noah Harari|2011
Steve Jobs|Walter Isaacson|2011
The Night Circus|Erin Morgenstern|2011
Shatter Me|Tahereh Mafi|2011
Miss Peregrine's Home for Peculiar Children|Ransom Riggs|2011
The Martian|Andy Weir|2011
Thinking, Fast and Slow|Daniel Kahneman|2011
Ready Player One|Ernest Cline|2011
Bossypants|Tina Fey|2011
11/22/63|Stephen King|2011
Fifty Shades Darker|E.L. James|2011
Beautiful Disaster|Jamie McGuire|2011
Mockingjay|Suzanne Collins|2010
Unbroken: A World War II Story of Survival, Resilience and Redemption|Laura Hillenbrand|2010
Clockwork Angel|Cassandra Clare|2010
The Immortal Life of Henrietta Lacks|Rebecca Skloot|2010
The Way of Kings|Brandon Sanderson|2010
The Lost Hero|Rick Riordan|2010
Room|Emma Donoghue|2010
Matched|Ally Condie|2010
It's Not Summer Without You|Jenny Han|2010
The Scorch Trials|James Dashner|2010
Winter Garden|Kristin Hannah|2010
Just Kids|Patti Smith|2010
Anna and the French Kiss|Stephanie Perkins|2010
What Alice Forgot|Liane Moriarty|2010
The Life-Changing Magic of Tidying Up: The Japanese Art of Decluttering and Organizing|Marie Kondō|2010
`),
  },
  {
    id: 'booker',
    from: 'Booker Prize',
    title: 'Every Booker winner',
    note: 'The Booker Prize for Fiction, every winner since 1969 · newest first',
    kind: 'prize',
    hue: 330,
    items: L(`
Flesh|David Szalay|2025
Orbital|Samantha Harvey|2024
Prophet Song|Paul Lynch|2023
The Seven Moons of Maali Almeida|Shehan Karunatilaka|2022
The Promise|Damon Galgut|2021
Shuggie Bain|Douglas Stuart|2020
The Testaments|Margaret Atwood|2019
Girl, Woman, Other|Bernardine Evaristo|2019
Milkman|Anna Burns|2018
Lincoln in the Bardo|George Saunders|2017
The Sellout|Paul Beatty|2016
A Brief History of Seven Killings|Marlon James|2015
The Narrow Road to the Deep North|Richard Flanagan|2014
The Luminaries|Eleanor Catton|2013
Bring Up the Bodies|Hilary Mantel|2012
The Sense of an Ending|Julian Barnes|2011
The Finkler Question|Howard Jacobson|2010
Wolf Hall|Hilary Mantel|2009
The White Tiger|Aravind Adiga|2008
The Gathering|Anne Enright|2007
The Inheritance of Loss|Kiran Desai|2006
The Sea|John Banville|2005
The Line of Beauty|Alan Hollinghurst|2004
Vernon God Little|DBC Pierre|2003
Life of Pi|Yann Martel|2002
True History of the Kelly Gang|Peter Carey|2001
The Blind Assassin|Margaret Atwood|2000
Disgrace|J.M. Coetzee|1999
Amsterdam|Ian McEwan|1998
The God of Small Things|Arundhati Roy|1997
Last Orders|Graham Swift|1996
The Ghost Road|Pat Barker|1995
How Late It Was, How Late|James Kelman|1994
Paddy Clarke Ha Ha Ha|Roddy Doyle|1993
The English Patient|Michael Ondaatje|1992
Sacred Hunger|Barry Unsworth|1992
The Famished Road|Ben Okri|1991
Possession|A.S. Byatt|1990
The Remains of the Day|Kazuo Ishiguro|1989
Oscar and Lucinda|Peter Carey|1988
Moon Tiger|Penelope Lively|1987
The Old Devils|Kingsley Amis|1986
The Bone People|Keri Hulme|1985
Hotel du Lac|Anita Brookner|1984
Life & Times of Michael K|J.M. Coetzee|1983
Schindler's Ark|Thomas Keneally|1982
Midnight's Children|Salman Rushdie|1981
Rites of Passage|William Golding|1980
Offshore|Penelope Fitzgerald|1979
The Sea, the Sea|Iris Murdoch|1978
Staying On|Paul Scott|1977
Saville|David Storey|1976
Heat and Dust|Ruth Prawer Jhabvala|1975
The Conservationist|Nadine Gordimer|1974
Holiday|Stanley Middleton|1974
The Siege of Krishnapur|J.G. Farrell|1973
G.|John Berger|1972
In a Free State|V.S. Naipaul|1971
The Elected Member|Bernice Rubens|1970
Something to Answer For|P.H. Newby|1969
`),
  },
  {
    id: 'pulitzer-fiction',
    from: 'Pulitzer Prize',
    title: 'Pulitzer winners · Fiction',
    note: 'The Pulitzer Prize for Fiction (for the Novel until 1947) · newest first',
    kind: 'prize',
    hue: 40,
    items: L(`
James|Percival Everett|2025
Night Watch|Jayne Anne Phillips|2024
Demon Copperhead|Barbara Kingsolver|2023
Trust|Hernan Diaz|2023
The Netanyahus|Joshua Cohen|2022
The Night Watchman|Louise Erdrich|2021
The Nickel Boys|Colson Whitehead|2020
The Overstory|Richard Powers|2019
Less|Andrew Sean Greer|2018
The Underground Railroad|Colson Whitehead|2017
The Sympathizer|Viet Thanh Nguyen|2016
All the Light We Cannot See|Anthony Doerr|2015
The Goldfinch|Donna Tartt|2014
The Orphan Master's Son|Adam Johnson|2013
A Visit from the Goon Squad|Jennifer Egan|2011
Tinkers|Paul Harding|2010
Olive Kitteridge|Elizabeth Strout|2009
The Brief Wondrous Life of Oscar Wao|Junot Díaz|2008
The Road|Cormac McCarthy|2007
March|Geraldine Brooks|2006
Gilead|Marilynne Robinson|2005
The Known World|Edward P. Jones|2004
Middlesex|Jeffrey Eugenides|2003
Empire Falls|Richard Russo|2002
The Amazing Adventures of Kavalier & Clay|Michael Chabon|2001
Interpreter of Maladies|Jhumpa Lahiri|2000
The Hours|Michael Cunningham|1999
American Pastoral|Philip Roth|1998
Martin Dressler|Steven Millhauser|1997
Independence Day|Richard Ford|1996
The Stone Diaries|Carol Shields|1995
The Shipping News|Annie Proulx|1994
A Good Scent from a Strange Mountain|Robert Olen Butler|1993
A Thousand Acres|Jane Smiley|1992
Rabbit at Rest|John Updike|1991
The Mambo Kings Play Songs of Love|Oscar Hijuelos|1990
Breathing Lessons|Anne Tyler|1989
Beloved|Toni Morrison|1988
A Summons to Memphis|Peter Taylor|1987
Lonesome Dove|Larry McMurtry|1986
Foreign Affairs|Alison Lurie|1985
Ironweed|William Kennedy|1984
The Color Purple|Alice Walker|1983
Rabbit Is Rich|John Updike|1982
A Confederacy of Dunces|John Kennedy Toole|1981
The Executioner's Song|Norman Mailer|1980
The Stories of John Cheever|John Cheever|1979
Elbow Room|James Alan McPherson|1978
Humboldt's Gift|Saul Bellow|1976
The Killer Angels|Michael Shaara|1975
The Optimist's Daughter|Eudora Welty|1973
Angle of Repose|Wallace Stegner|1972
Collected Stories|Jean Stafford|1970
House Made of Dawn|N. Scott Momaday|1969
The Confessions of Nat Turner|William Styron|1968
The Fixer|Bernard Malamud|1967
The Collected Stories of Katherine Anne Porter|Katherine Anne Porter|1966
The Keepers of the House|Shirley Ann Grau|1965
The Reivers|William Faulkner|1963
The Edge of Sadness|Edwin O'Connor|1962
To Kill a Mockingbird|Harper Lee|1961
Advise and Consent|Allen Drury|1960
The Travels of Jaimie McPheeters|Robert Lewis Taylor|1959
A Death in the Family|James Agee|1958
Andersonville|MacKinlay Kantor|1956
A Fable|William Faulkner|1955
The Old Man and the Sea|Ernest Hemingway|1953
The Caine Mutiny|Herman Wouk|1952
The Town|Conrad Richter|1951
The Way West|A.B. Guthrie Jr.|1950
Guard of Honor|James Gould Cozzens|1949
Tales of the South Pacific|James A. Michener|1948
All the King's Men|Robert Penn Warren|1947
A Bell for Adano|John Hersey|1945
Journey in the Dark|Martin Flavin|1944
Dragon's Teeth|Upton Sinclair|1943
In This Our Life|Ellen Glasgow|1942
The Grapes of Wrath|John Steinbeck|1940
The Yearling|Marjorie Kinnan Rawlings|1939
The Late George Apley|John P. Marquand|1938
Gone with the Wind|Margaret Mitchell|1937
Honey in the Horn|H.L. Davis|1936
Now in November|Josephine Johnson|1935
Lamb in His Bosom|Caroline Miller|1934
The Store|T.S. Stribling|1933
The Good Earth|Pearl S. Buck|1932
Years of Grace|Margaret Ayer Barnes|1931
Laughing Boy|Oliver La Farge|1930
Scarlet Sister Mary|Julia Peterkin|1929
The Bridge of San Luis Rey|Thornton Wilder|1928
Early Autumn|Louis Bromfield|1927
Arrowsmith|Sinclair Lewis|1926
So Big|Edna Ferber|1925
The Able McLaughlins|Margaret Wilson|1924
One of Ours|Willa Cather|1923
Alice Adams|Booth Tarkington|1922
The Age of Innocence|Edith Wharton|1921
The Magnificent Ambersons|Booth Tarkington|1919
His Family|Ernest Poole|1918
`),
  },
  {
    id: 'pulitzer-nonfiction',
    from: 'Pulitzer Prize',
    title: 'Pulitzer winners · Nonfiction',
    note: 'The Pulitzer Prize for General Nonfiction, since 1962 · newest first',
    kind: 'prize',
    nonfiction: true,
    hue: 55,
    items: L(`
Soldiers and Kings|Jason De León|2025
A Day in the Life of Abed Salama|Nathan Thrall|2024
His Name Is George Floyd|Robert Samuels|2023
Invisible Child|Andrea Elliott|2022
Wilmington's Lie|David Zucchino|2021
The Undying|Anne Boyer|2020
The End of the Myth|Greg Grandin|2020
Amity and Prosperity|Eliza Griswold|2019
Locking Up Our Own|James Forman Jr.|2018
Evicted|Matthew Desmond|2017
Black Flags|Joby Warrick|2016
The Sixth Extinction|Elizabeth Kolbert|2015
Toms River|Dan Fagin|2014
Devil in the Grove|Gilbert King|2013
The Swerve|Stephen Greenblatt|2012
The Emperor of All Maladies|Siddhartha Mukherjee|2011
The Dead Hand|David E. Hoffman|2010
Slavery by Another Name|Douglas A. Blackmon|2009
The Years of Extermination|Saul Friedländer|2008
The Looming Tower|Lawrence Wright|2007
Imperial Reckoning|Caroline Elkins|2006
Ghost Wars|Steve Coll|2005
Gulag|Anne Applebaum|2004
A Problem from Hell|Samantha Power|2003
Carry Me Home|Diane McWhorter|2002
Hirohito and the Making of Modern Japan|Herbert P. Bix|2001
Embracing Defeat|John W. Dower|2000
Annals of the Former World|John McPhee|1999
Guns, Germs, and Steel|Jared Diamond|1998
Ashes to Ashes|Richard Kluger|1997
The Haunted Land|Tina Rosenberg|1996
The Beak of the Finch|Jonathan Weiner|1995
Lenin's Tomb|David Remnick|1994
Lincoln at Gettysburg|Garry Wills|1993
The Prize|Daniel Yergin|1992
The Ants|Bert Hölldobler|1991
And Their Children After Them|Dale Maharidge|1990
A Bright Shining Lie|Neil Sheehan|1989
The Making of the Atomic Bomb|Richard Rhodes|1988
Arab and Jew|David K. Shipler|1987
Common Ground|J. Anthony Lukas|1986
Move Your Shadow|Joseph Lelyveld|1986
The Good War|Studs Terkel|1985
The Social Transformation of American Medicine|Paul Starr|1984
Is There No Place on Earth for Me?|Susan Sheehan|1983
The Soul of a New Machine|Tracy Kidder|1982
Fin-de-Siècle Vienna|Carl E. Schorske|1981
Gödel, Escher, Bach|Douglas R. Hofstadter|1980
On Human Nature|Edward O. Wilson|1979
The Dragons of Eden|Carl Sagan|1978
Beautiful Swimmers|William W. Warner|1977
Why Survive?|Robert N. Butler|1976
Pilgrim at Tinker Creek|Annie Dillard|1975
The Denial of Death|Ernest Becker|1974
Fire in the Lake|Frances FitzGerald|1973
Children of Crisis|Robert Coles|1973
Stilwell and the American Experience in China|Barbara W. Tuchman|1972
The Rising Sun|John Toland|1971
Gandhi's Truth|Erik H. Erikson|1970
The Armies of the Night|Norman Mailer|1969
So Human an Animal|René Dubos|1969
Rousseau and Revolution|Will Durant|1968
The Problem of Slavery in Western Culture|David Brion Davis|1967
Wandering Through Winter|Edwin Way Teale|1966
O Strange New World|Howard Mumford Jones|1965
Anti-intellectualism in American Life|Richard Hofstadter|1964
The Guns of August|Barbara W. Tuchman|1963
The Making of the President 1960|Theodore H. White|1962
`),
  },
  {
    id: 'hugo',
    from: 'Hugo Award',
    title: 'Hugo winners · Best Novel',
    note: 'Science fiction and fantasy’s readers’ award, every Best Novel since 1953 · newest first',
    kind: 'prize',
    genre: 'scifi',
    hue: 265,
    items: L(`
The Tainted Cup|Robert Jackson Bennett|2025
Some Desperate Glory|Emily Tesh|2024
Nettle & Bone|T. Kingfisher|2023
A Desolation Called Peace|Arkady Martine|2022
Network Effect|Martha Wells|2021
A Memory Called Empire|Arkady Martine|2020
The Calculating Stars|Mary Robinette Kowal|2019
The Stone Sky|N.K. Jemisin|2018
The Obelisk Gate|N.K. Jemisin|2017
The Fifth Season|N.K. Jemisin|2016
The Three-Body Problem|Liu Cixin|2015
Ancillary Justice|Ann Leckie|2014
Redshirts|John Scalzi|2013
Among Others|Jo Walton|2012
Blackout|Connie Willis|2011
The City & the City|China Miéville|2010
The Windup Girl|Paolo Bacigalupi|2010
The Graveyard Book|Neil Gaiman|2009
The Yiddish Policemen's Union|Michael Chabon|2008
Rainbows End|Vernor Vinge|2007
Spin|Robert Charles Wilson|2006
Jonathan Strange & Mr Norrell|Susanna Clarke|2005
Paladin of Souls|Lois McMaster Bujold|2004
Hominids|Robert J. Sawyer|2003
American Gods|Neil Gaiman|2002
Harry Potter and the Goblet of Fire|J.K. Rowling|2001
A Deepness in the Sky|Vernor Vinge|2000
To Say Nothing of the Dog|Connie Willis|1999
Forever Peace|Joe Haldeman|1998
Blue Mars|Kim Stanley Robinson|1997
The Diamond Age|Neal Stephenson|1996
Mirror Dance|Lois McMaster Bujold|1995
Green Mars|Kim Stanley Robinson|1994
A Fire Upon the Deep|Vernor Vinge|1993
Doomsday Book|Connie Willis|1993
Barrayar|Lois McMaster Bujold|1992
The Vor Game|Lois McMaster Bujold|1991
Hyperion|Dan Simmons|1990
Cyteen|C.J. Cherryh|1989
The Uplift War|David Brin|1988
Speaker for the Dead|Orson Scott Card|1987
Ender's Game|Orson Scott Card|1986
Neuromancer|William Gibson|1985
Startide Rising|David Brin|1984
Foundation's Edge|Isaac Asimov|1983
Downbelow Station|C.J. Cherryh|1982
The Snow Queen|Joan D. Vinge|1981
The Fountains of Paradise|Arthur C. Clarke|1980
Dreamsnake|Vonda N. McIntyre|1979
Gateway|Frederik Pohl|1978
Where Late the Sweet Birds Sang|Kate Wilhelm|1977
The Forever War|Joe Haldeman|1976
The Dispossessed|Ursula K. Le Guin|1975
Rendezvous with Rama|Arthur C. Clarke|1974
The Gods Themselves|Isaac Asimov|1973
To Your Scattered Bodies Go|Philip José Farmer|1972
Ringworld|Larry Niven|1971
The Left Hand of Darkness|Ursula K. Le Guin|1970
Stand on Zanzibar|John Brunner|1969
Lord of Light|Roger Zelazny|1968
The Moon Is a Harsh Mistress|Robert A. Heinlein|1967
Dune|Frank Herbert|1966
This Immortal|Roger Zelazny|1966
The Wanderer|Fritz Leiber|1965
Way Station|Clifford D. Simak|1964
The Man in the High Castle|Philip K. Dick|1963
Stranger in a Strange Land|Robert A. Heinlein|1962
A Canticle for Leibowitz|Walter M. Miller Jr.|1961
Starship Troopers|Robert A. Heinlein|1960
A Case of Conscience|James Blish|1959
The Big Time|Fritz Leiber|1958
Double Star|Robert A. Heinlein|1956
They'd Rather Be Right|Mark Clifton|1955
The Demolished Man|Alfred Bester|1953
`),
  },
  {
    id: 'nebula',
    from: 'Nebula Award',
    title: 'Nebula winners · Best Novel',
    note: 'Chosen by science fiction and fantasy writers, every Best Novel · newest first',
    kind: 'prize',
    genre: 'scifi',
    hue: 290,
    items: L(`
Someone You Can Build a Nest In|John Wiswell|2024
The Saint of Bright Doors|Vajra Chandrasekera|2023
Babel|R.F. Kuang|2022
A Master of Djinn|P. Djèlí Clark|2021
Network Effect|Martha Wells|2020
A Song for a New Day|Sarah Pinsker|2019
The Calculating Stars|Mary Robinette Kowal|2018
The Stone Sky|N.K. Jemisin|2017
All the Birds in the Sky|Charlie Jane Anders|2016
Uprooted|Naomi Novik|2015
Annihilation|Jeff VanderMeer|2014
Ancillary Justice|Ann Leckie|2013
2312|Kim Stanley Robinson|2012
Among Others|Jo Walton|2011
Blackout|Connie Willis|2010
The Windup Girl|Paolo Bacigalupi|2009
Powers|Ursula K. Le Guin|2008
The Yiddish Policemen's Union|Michael Chabon|2007
Seeker|Jack McDevitt|2006
Camouflage|Joe Haldeman|2005
Paladin of Souls|Lois McMaster Bujold|2004
The Speed of Dark|Elizabeth Moon|2003
American Gods|Neil Gaiman|2002
The Quantum Rose|Catherine Asaro|2001
Darwin's Radio|Greg Bear|2000
Parable of the Talents|Octavia E. Butler|1999
Forever Peace|Joe Haldeman|1998
The Moon and the Sun|Vonda N. McIntyre|1997
Slow River|Nicola Griffith|1996
The Terminal Experiment|Robert J. Sawyer|1995
Moving Mars|Greg Bear|1994
Red Mars|Kim Stanley Robinson|1993
Doomsday Book|Connie Willis|1992
Stations of the Tide|Michael Swanwick|1991
Tehanu|Ursula K. Le Guin|1990
The Healer's War|Elizabeth Ann Scarborough|1989
Falling Free|Lois McMaster Bujold|1988
The Falling Woman|Pat Murphy|1987
Speaker for the Dead|Orson Scott Card|1986
Ender's Game|Orson Scott Card|1985
Neuromancer|William Gibson|1984
Startide Rising|David Brin|1983
No Enemy But Time|Michael Bishop|1982
The Claw of the Conciliator|Gene Wolfe|1981
Timescape|Gregory Benford|1980
The Fountains of Paradise|Arthur C. Clarke|1979
Dreamsnake|Vonda N. McIntyre|1978
Gateway|Frederik Pohl|1977
Man Plus|Frederik Pohl|1976
The Forever War|Joe Haldeman|1975
The Dispossessed|Ursula K. Le Guin|1974
Rendezvous with Rama|Arthur C. Clarke|1973
The Gods Themselves|Isaac Asimov|1972
A Time of Changes|Robert Silverberg|1971
Ringworld|Larry Niven|1970
The Left Hand of Darkness|Ursula K. Le Guin|1969
Rite of Passage|Alexei Panshin|1968
The Einstein Intersection|Samuel R. Delany|1967
Flowers for Algernon|Daniel Keyes|1966
Babel-17|Samuel R. Delany|1966
Dune|Frank Herbert|1965
`),
  },
];
